import json
from datetime import datetime, timedelta, timezone

from sqlalchemy import text
from sqlalchemy.orm import Session


class AegisRepository:
    COLLECTION_ORDERS = {
        "recent": "f.id DESC",
        "oldest": "f.id ASC",
        "pending-high": "f.monto_pendiente DESC, f.id DESC",
        "pending-low": "f.monto_pendiente ASC, f.id DESC",
    }

    def __init__(self, db: Session):
        self.db = db

    def snapshot(self) -> None:
        self.db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"))

    def guide_choices(self, user_id: int, is_admin: bool, agency_id: int | None = None,
                      product_query: str = ""):
        agencies = self.db.execute(text("""
            SELECT a.id, a.nombre FROM agencias a
            WHERE NOT a.eliminado AND a.estado::text = 'ACTIVO'
              AND (:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                   WHERE s.user_id = :user_id AND s.agency_id = a.id))
            ORDER BY a.nombre, a.id LIMIT 513
        """), {"user_id": user_id, "is_admin": is_admin}).mappings().all()
        products = self.db.execute(text("""
            SELECT p.id, p.nombre, p.precio FROM producto p
            WHERE NOT p.eliminado AND p.estado::text = 'ACTIVO'
              AND (:product_query = '' OR
                translate(lower(p.nombre), 'áéíóúüñ', 'aeiouun') LIKE
                translate(lower(:pattern), 'áéíóúüñ', 'aeiouun')
                OR p.codigo ILIKE :pattern)
            ORDER BY CASE WHEN :agency_id IS NOT NULL AND EXISTS (
                SELECT 1 FROM detalle_guia d JOIN guia g ON g.id = d.guia_id
                WHERE d.producto_id = p.id AND g.agencia_id = :agency_id) THEN 0 ELSE 1 END,
                p.nombre, p.id LIMIT 121
        """), {"agency_id": agency_id, "product_query": product_query,
               "pattern": f"%{product_query}%"}).mappings().all()
        rates = self.db.execute(text("""
            SELECT DISTINCT d.porcentaje_cobro AS rate
            FROM detalle_guia d JOIN guia g ON g.id = d.guia_id
            WHERE g.agencia_id = :agency_id AND d.porcentaje_cobro BETWEEN 0 AND 100
            ORDER BY rate LIMIT 12
        """), {"agency_id": agency_id}).mappings().all() if agency_id else []
        last = self.db.execute(text("""
            SELECT max(substring(numero_guia FROM 2)::bigint)
            FROM guia WHERE numero_guia ~ '^G[0-9]{1,9}$'
        """)).scalar()
        return {"agencies": agencies, "products": products, "rates": rates, "last": last}

    def guide_agency(self, agency_id: int, user_id: int, is_admin: bool, lock: bool = False):
        suffix = "FOR SHARE" if lock else ""
        return self.db.execute(text(f"""
            SELECT a.id, a.nombre FROM agencias a
            WHERE a.id = :agency_id AND NOT a.eliminado AND a.estado::text = 'ACTIVO'
              AND (:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                  WHERE s.user_id = :user_id AND s.agency_id = a.id)) {suffix}
        """), {"agency_id": agency_id, "user_id": user_id,
               "is_admin": is_admin}).mappings().first()

    def liquidatable_guides_for_agency(self, agency_id: int, limit: int = 30):
        return self.db.execute(text("""
            SELECT id FROM guia
            WHERE agencia_id = :agency_id
              AND estado::text IN ('EN_VENTA', 'PENDIENTE_LIQUIDACION', 'PARCIALMENTE_LIQUIDADA')
            ORDER BY fecha, id LIMIT :limit
        """), {"agency_id": agency_id, "limit": limit}).scalars().all()

    def guide_products(self, ids: list[int]):
        return self.db.execute(text("""
            SELECT id, nombre FROM producto
            WHERE id = ANY(:ids) AND NOT eliminado AND estado::text = 'ACTIVO'
            FOR SHARE
        """), {"ids": ids}).mappings().all()

    def create_guide(self, number: str, guide_date, agency_id: int, notes: str,
                     lines: list[dict], agency_name: str):
        guide_id = self.db.execute(text("""
            INSERT INTO guia (numero_guia, fecha, agencia_id, observacion, estado, created_at, updated_at)
            VALUES (:number, :guide_date, :agency_id, :notes, 'EN_VENTA', now(), now())
            ON CONFLICT (numero_guia) DO NOTHING RETURNING id
        """), {"number": number, "guide_date": guide_date,
               "agency_id": agency_id, "notes": notes or None}).scalar()
        if guide_id is None:
            return None
        for line in lines:
            detail_id = self.db.execute(text("""
                INSERT INTO detalle_guia
                    (guia_id, producto_id, cantidad, precio, porcentaje_cobro, created_at, updated_at)
                VALUES (:guide_id, :product_id, :quantity, :price, :rate, now(), now())
                RETURNING id
            """), {"guide_id": guide_id, **line}).scalar_one()
            self.db.execute(text("""
                INSERT INTO movimientos_inventario
                    (producto_id, tipo, cantidad, fecha, observacion, detalle_guia_id,
                     created_at, updated_at)
                VALUES (:product_id, 'SALIDA_GUIA', :quantity, :guide_date, :agency_name,
                        :detail_id, now(), now())
            """), {"product_id": line["product_id"], "quantity": line["quantity"],
                   "guide_date": guide_date, "agency_name": agency_name,
                   "detail_id": detail_id})
        return guide_id

    def users(self, query: str, page: int, size: int):
        return self.db.execute(text("""
            SELECT id, nombre, username, rol::text AS role, activo, row_version,
                   count(*) OVER () AS total
            FROM usuarios
            WHERE :query = '' OR nombre ILIKE :pattern OR username ILIKE :pattern
            ORDER BY nombre, id LIMIT :size OFFSET :offset
        """), {"query": query, "pattern": f"%{query}%", "size": size,
               "offset": (page - 1) * size}).mappings().all()

    def user(self, user_id: int, lock: bool = False):
        suffix = "FOR UPDATE" if lock else ""
        return self.db.execute(text(f"""
            SELECT id, nombre, username, rol::text AS role, activo, row_version
            FROM usuarios WHERE id = :user_id {suffix}
        """), {"user_id": user_id}).mappings().first()

    def user_agencies(self, user_id: int, page: int, size: int):
        return self.db.execute(text("""
            SELECT a.id, a.codigo, a.nombre,
                   (s.user_id IS NOT NULL) AS assigned,
                   count(*) OVER () AS total
            FROM agencias a LEFT JOIN aegis_agency_access s
                ON s.agency_id = a.id AND s.user_id = :user_id
            WHERE NOT a.eliminado
            ORDER BY a.nombre, a.id LIMIT :size OFFSET :offset
        """), {"user_id": user_id, "size": size,
               "offset": (page - 1) * size}).mappings().all()

    def create_user(self, name: str, username: str, password_hash: str, role: str):
        return self.db.execute(text("""
            INSERT INTO usuarios (nombre, username, password_hash, rol, activo,
                                  created_at, updated_at, row_version)
            VALUES (:name, :username, :password_hash, :role, true,
                    now(), now(), 1)
            ON CONFLICT (username) DO NOTHING
            RETURNING id, row_version
        """), {"name": name, "username": username,
               "password_hash": password_hash, "role": role}).mappings().one_or_none()

    def update_user(self, user_id: int, name: str, role: str, password_hash: str | None):
        return self.db.execute(text("""
            UPDATE usuarios SET nombre = :name, rol = :role,
                password_hash = coalesce(:password_hash, password_hash), updated_at = now()
            WHERE id = :user_id RETURNING row_version
        """), {"user_id": user_id, "name": name, "role": role,
               "password_hash": password_hash}).mappings().one()

    def change_user_status(self, user_id: int, active: bool):
        return self.db.execute(text("""
            UPDATE usuarios SET activo = :active, updated_at = now()
            WHERE id = :user_id RETURNING row_version
        """), {"user_id": user_id, "active": active}).mappings().one()

    def set_user_agency(self, user_id: int, agency_id: int, assigned: bool):
        if assigned:
            self.db.execute(text("""
                INSERT INTO aegis_agency_access (user_id, agency_id)
                VALUES (:user_id, :agency_id) ON CONFLICT DO NOTHING
            """), {"user_id": user_id, "agency_id": agency_id})
        else:
            self.db.execute(text("""
                DELETE FROM aegis_agency_access
                WHERE user_id = :user_id AND agency_id = :agency_id
            """), {"user_id": user_id, "agency_id": agency_id})
        return self.db.execute(text("""
            UPDATE usuarios SET updated_at = now() WHERE id = :user_id
            RETURNING row_version
        """), {"user_id": user_id}).mappings().one()

    def movement(self, movement_id: int, lock: bool = False):
        suffix = "FOR UPDATE" if lock else ""
        return self.db.execute(text(f"""
            SELECT id, producto_id, tipo::text AS type, cantidad, fecha,
                   observacion, detalle_guia_id, detalle_liquidacion_id, row_version
            FROM movimientos_inventario WHERE id = :movement_id {suffix}
        """), {"movement_id": movement_id}).mappings().first()

    def create_movement(self, product_id: int, movement_type: str, quantity, date_value, notes: str):
        return self.db.execute(text("""
            INSERT INTO movimientos_inventario
                (producto_id, tipo, cantidad, fecha, observacion, created_at, updated_at, row_version)
            VALUES (:product_id, :type, :quantity, :date_value, :notes, now(), now(), 1)
            RETURNING id, row_version
        """), {"product_id": product_id, "type": movement_type,
               "quantity": quantity, "date_value": date_value,
               "notes": notes or None}).mappings().one()

    def update_movement(self, movement_id: int, movement_type: str, quantity, date_value, notes: str):
        return self.db.execute(text("""
            UPDATE movimientos_inventario
            SET tipo = :type, cantidad = :quantity, fecha = :date_value,
                observacion = :notes, updated_at = now()
            WHERE id = :movement_id RETURNING row_version
        """), {"movement_id": movement_id, "type": movement_type,
               "quantity": quantity, "date_value": date_value,
               "notes": notes or None}).mappings().one()

    def dashboard(self, user_id: int, is_admin: bool):
        return self.db.execute(text("""
            WITH visible_agencies AS (
                SELECT a.id FROM agencias a
                WHERE NOT a.eliminado
                  AND (:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                      WHERE s.user_id = :user_id AND s.agency_id = a.id))
            ), collection_totals AS (
                SELECT count(*) AS collections,
                       count(*) FILTER (WHERE c.estado::text = 'PENDIENTE') AS pending,
                       coalesce(sum(c.monto_pendiente) FILTER
                           (WHERE c.estado::text = 'PENDIENTE'), 0) AS outstanding
                FROM cobranzas c
                JOIN liquidaciones l ON l.id = c.liquidacion_id
                JOIN guia g ON g.id = l.guia_id
                JOIN visible_agencies a ON a.id = g.agencia_id
            )
            SELECT (SELECT count(*) FROM visible_agencies) AS agencies,
                   (SELECT count(*) FROM guia g JOIN visible_agencies a
                       ON a.id = g.agencia_id) AS guides,
                   collection_totals.collections, collection_totals.pending,
                   collection_totals.outstanding
            FROM collection_totals
        """), {"user_id": user_id, "is_admin": is_admin}).mappings().one()

    def agency(self, agency_id: int, user_id: int, is_admin: bool, lock: bool = False):
        suffix = "FOR UPDATE OF a" if lock else ""
        return self.db.execute(text(f"""
            SELECT a.id, a.codigo, a.nombre, a.agente, a.propietario,
                   a.telefono, a.direccion, a.ruta, a.estado, a.row_version
            FROM agencias a
            WHERE a.id = :agency_id AND NOT a.eliminado
              AND (:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                  WHERE s.user_id = :user_id AND s.agency_id = a.id))
            {suffix}
        """), {"agency_id": agency_id, "user_id": user_id, "is_admin": is_admin}).mappings().first()

    def create_agency(self, fields: dict, user_id: int, is_admin: bool):
        self.db.execute(text("SELECT pg_advisory_xact_lock(hashtext('sidec-agency-code'))"))
        next_code = self.db.execute(text("""
            SELECT coalesce(max(substring(codigo FROM 2)::int), 0) + 1
            FROM agencias WHERE codigo ~ '^A[0-9]+$'
        """)).scalar_one()
        row = self.db.execute(text("""
            INSERT INTO agencias(codigo, nombre, propietario, agente, telefono, direccion,
                                 estado, eliminado, row_version)
            VALUES (:code, :name, :owner, :agent, :phone, :address,
                    'ACTIVO', false, 1)
            RETURNING id, row_version
        """), {"code": f"A{next_code:03d}", **fields}).mappings().one()
        if not is_admin:
            self.db.execute(text("""
                INSERT INTO aegis_agency_access(user_id, agency_id)
                VALUES (:user_id, :agency_id)
                ON CONFLICT DO NOTHING
            """), {"user_id": user_id, "agency_id": row["id"]})
        return row

    def update_agency(self, agency_id: int, fields: dict):
        return self.db.execute(text("""
            UPDATE agencias SET nombre = :name, propietario = :owner,
                agente = :agent, telefono = :phone, direccion = :address
            WHERE id = :agency_id RETURNING row_version
        """), {"agency_id": agency_id, **fields}).mappings().one()

    def change_agency(self, agency_id: int, action: str):
        if action == "delete":
            active = self.db.execute(text("""
                SELECT count(*) FROM guia WHERE agencia_id = :agency_id
                  AND estado::text IN ('EN_VENTA', 'PENDIENTE_LIQUIDACION',
                                       'PARCIALMENTE_LIQUIDADA')
            """), {"agency_id": agency_id}).scalar_one()
            if active:
                return None
            statement = "UPDATE agencias SET eliminado = true WHERE id = :agency_id RETURNING row_version"
        else:
            status = "INACTIVO" if action == "deactivate" else "ACTIVO"
            statement = f"UPDATE agencias SET estado = '{status}' WHERE id = :agency_id RETURNING row_version"
        return self.db.execute(text(statement), {"agency_id": agency_id}).mappings().one()

    def agencies(self, query: str, status: str, page: int, size: int,
                 user_id: int, is_admin: bool):
        return self.db.execute(text("""
            SELECT a.id, a.codigo, a.nombre, a.propietario, a.agente,
                   a.telefono, a.estado, a.row_version,
                   count(*) OVER () AS total
            FROM agencias a
            WHERE NOT a.eliminado
              AND (:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                  WHERE s.user_id = :user_id AND s.agency_id = a.id))
              AND (:status = 'ALL' OR a.estado::text = :status)
              AND (:query = '' OR a.nombre ILIKE :pattern OR a.codigo ILIKE :pattern
                   OR a.propietario ILIKE :pattern OR a.agente ILIKE :pattern)
            ORDER BY CASE WHEN a.estado::text = 'ACTIVO' THEN 0 ELSE 1 END,
                     a.nombre, a.id
            LIMIT :size OFFSET :offset
        """), {"query": query, "pattern": f"%{query}%", "status": status, "size": size,
               "offset": (page - 1) * size, "user_id": user_id, "is_admin": is_admin}).mappings().all()

    def products(self, query: str, status: str, page: int, size: int):
        return self.db.execute(text("""
            SELECT id, codigo, nombre, categoria, precio, estado, row_version,
                   count(*) OVER () AS total
            FROM producto
            WHERE NOT eliminado AND (:status = 'ALL' OR estado::text = :status)
              AND (:query = '' OR codigo ILIKE :pattern OR nombre ILIKE :pattern
                   OR categoria ILIKE :pattern)
            ORDER BY nombre, id LIMIT :size OFFSET :offset
        """), {"query": query, "pattern": f"%{query}%", "status": status,
               "size": size, "offset": (page - 1) * size}).mappings().all()

    def product(self, product_id: int, lock: bool = False):
        suffix = "FOR UPDATE" if lock else ""
        return self.db.execute(text(f"""
            SELECT id, codigo, nombre, categoria, precio, estado, row_version
            FROM producto WHERE id = :product_id AND NOT eliminado {suffix}
        """), {"product_id": product_id}).mappings().first()

    def create_product(self, fields: dict):
        self.db.execute(text("SELECT pg_advisory_xact_lock(hashtext('sidec-product-code'))"))
        next_code = self.db.execute(text("""
            SELECT coalesce(max(substring(codigo FROM 2)::int), 0) + 1
            FROM producto WHERE codigo ~ '^P[0-9]+$'
        """)).scalar_one()
        return self.db.execute(text("""
            INSERT INTO producto(codigo, nombre, categoria, precio, estado, eliminado, row_version)
            VALUES (:code, :name, :category, :price, 'ACTIVO', false, 1)
            RETURNING id, row_version
        """), {"code": f"P{next_code:03d}", **fields}).mappings().one()

    def update_product(self, product_id: int, fields: dict):
        return self.db.execute(text("""
            UPDATE producto SET nombre = :name, categoria = :category, precio = :price
            WHERE id = :product_id RETURNING row_version
        """), {"product_id": product_id, **fields}).mappings().one()

    def change_product(self, product_id: int, action: str):
        if action == "delete":
            active = self.db.execute(text("""
                SELECT count(*) FROM detalle_guia d JOIN guia g ON g.id = d.guia_id
                WHERE d.producto_id = :product_id AND g.estado::text IN
                    ('EN_VENTA', 'PENDIENTE_LIQUIDACION', 'PARCIALMENTE_LIQUIDADA')
            """), {"product_id": product_id}).scalar_one()
            if active:
                return None
            statement = "UPDATE producto SET eliminado = true WHERE id = :product_id RETURNING row_version"
        else:
            status = "INACTIVO" if action == "deactivate" else "ACTIVO"
            statement = f"UPDATE producto SET estado = '{status}' WHERE id = :product_id RETURNING row_version"
        return self.db.execute(text(statement), {"product_id": product_id}).mappings().one()

    def catalog(self, view: str, query: str, page: int, size: int,
                user_id: int, is_admin: bool, status: str = "ALL"):
        statements = {
            "products": """
                SELECT p.id, p.codigo AS code, p.nombre AS name,
                       p.categoria AS detail, p.estado::text AS status,
                       p.precio AS amount, count(*) OVER () AS total
                FROM producto p
                WHERE NOT p.eliminado
                  AND (:query = '' OR p.codigo ILIKE :pattern OR p.nombre ILIKE :pattern)
                ORDER BY p.nombre, p.id LIMIT :size OFFSET :offset
            """,
            "guides": """
                SELECT g.id, g.numero_guia AS code, a.nombre AS name,
                       g.fecha::text AS detail, g.estado::text AS status,
                       NULL AS amount, count(*) OVER () AS total
                FROM guia g JOIN agencias a ON a.id = g.agencia_id
                WHERE NOT a.eliminado
                  AND (:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                      WHERE s.user_id = :user_id AND s.agency_id = a.id))
                  AND (:status = 'ALL' OR g.estado::text = :status OR
                       (:status = 'LIQUIDATABLE' AND g.estado::text IN
                        ('EN_VENTA', 'PENDIENTE_LIQUIDACION', 'PARCIALMENTE_LIQUIDADA')))
                  AND (:query = '' OR g.numero_guia ILIKE :pattern OR a.nombre ILIKE :pattern)
                ORDER BY g.fecha DESC, g.id DESC LIMIT :size OFFSET :offset
            """,
            "liquidations": """
                SELECT l.id, g.numero_guia AS code, a.nombre AS name,
                       l.fecha::text AS detail, l.estado::text AS status,
                       NULL AS amount, count(*) OVER () AS total
                FROM liquidaciones l JOIN guia g ON g.id = l.guia_id
                JOIN agencias a ON a.id = g.agencia_id
                WHERE NOT a.eliminado
                  AND (:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                      WHERE s.user_id = :user_id AND s.agency_id = a.id))
                  AND (:query = '' OR g.numero_guia ILIKE :pattern OR a.nombre ILIKE :pattern)
                ORDER BY l.fecha DESC, l.id DESC LIMIT :size OFFSET :offset
            """,
            "inventory": """
                SELECT p.id, p.codigo AS code, p.nombre AS name,
                       p.categoria AS detail, p.estado::text AS status,
                       coalesce(sum(CASE WHEN m.tipo::text IN
                           ('STOCK_INICIAL', 'INGRESO', 'DEVOLUCION')
                           THEN m.cantidad ELSE -m.cantidad END), 0) AS amount,
                       count(*) OVER () AS total
                FROM producto p LEFT JOIN movimientos_inventario m ON m.producto_id = p.id
                WHERE NOT p.eliminado
                  AND (:query = '' OR p.codigo ILIKE :pattern OR p.nombre ILIKE :pattern)
                GROUP BY p.id, p.codigo, p.nombre, p.categoria, p.estado
                ORDER BY p.nombre, p.id LIMIT :size OFFSET :offset
            """,
        }
        return self.db.execute(text(statements[view]), {
            "query": query, "pattern": f"%{query}%", "size": size,
            "offset": (page - 1) * size, "user_id": user_id, "is_admin": is_admin,
            "status": status,
        }).mappings().all()

    def scoped_record(self, kind: str, record_id: int, user_id: int, is_admin: bool,
                      *, lock: bool = False):
        params = {"record_id": record_id, "user_id": user_id, "is_admin": is_admin}
        liquidations = kind == "liquidations"
        join = "JOIN liquidaciones l ON l.guia_id = g.id" if liquidations else ""
        record = "l" if liquidations else "g"
        where = f"""
            FROM guia g JOIN agencias a ON a.id = g.agencia_id {join}
            WHERE {record}.id = :record_id AND NOT a.eliminado
              AND (:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                   WHERE s.user_id = :user_id AND s.agency_id = a.id))
        """
        fields = (f"{record}.id, {record}.estado::text AS status, {record}.row_version, "
                  "g.numero_guia, g.id AS guide_id, g.agencia_id")
        if lock:
            # Serialize guide, line and liquidation changes in the same order as the REST services.
            guide = self.db.execute(text(f"SELECT g.agencia_id {where} FOR UPDATE OF g"), params).scalar()
            if guide is None or not self.scoped_edit_agency(guide, user_id, is_admin, lock=True):
                return None
        suffix = "FOR UPDATE OF l" if lock and liquidations else ""
        return self.db.execute(text(f"SELECT {fields} {where} {suffix}"), params).mappings().first()

    def scoped_edit_agency(self, agency_id: int, user_id: int, is_admin: bool, *, lock: bool = False):
        params = {"agency_id": agency_id, "user_id": user_id}
        if not is_admin and not self.db.execute(text("""
            SELECT 1 FROM aegis_agency_access WHERE user_id = :user_id AND agency_id = :agency_id
        """ + (" FOR SHARE" if lock else "")), params).first():
            return None
        return self.db.execute(text("""
            SELECT id FROM agencias WHERE id = :agency_id AND NOT eliminado
        """ + (" FOR SHARE" if lock else "")), params).first()

    def guide_edit_choices(self, user_id: int, is_admin: bool, query: str):
        params = {"user_id": user_id, "is_admin": is_admin,
                  "query": query, "pattern": f"%{query}%"}
        agencies = self.db.execute(text("""
            SELECT id, nombre FROM agencias a WHERE NOT eliminado
              AND (:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                   WHERE s.user_id = :user_id AND s.agency_id = a.id))
            ORDER BY nombre, id LIMIT 513
        """), params).mappings().all()
        products = self.db.execute(text("""
            SELECT p.id, p.nombre, p.precio FROM producto p
            WHERE NOT p.eliminado AND (:query = '' OR p.nombre ILIKE :pattern OR p.codigo ILIKE :pattern)
            ORDER BY p.nombre, p.id
            LIMIT 120
        """), params).mappings().all()
        return agencies, products

    def editable_products(self, ids: list[int], guide_id: int):
        return self.db.execute(text("""
            SELECT p.id FROM producto p
            WHERE p.id = ANY(:ids) AND (NOT p.eliminado OR EXISTS (
                SELECT 1 FROM detalle_guia d WHERE d.guia_id = :guide_id AND d.producto_id = p.id))
            FOR SHARE OF p
        """), {"ids": ids, "guide_id": guide_id}).scalars().all()

    def catalog_detail(self, kind: str, record_id: int, page: int, size: int,
                       user_id: int, is_admin: bool):
        scope = """(:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                   WHERE s.user_id = :user_id AND s.agency_id = a.id))"""
        parents = {
            "guides": f"""
                SELECT g.numero_guia AS code, a.nombre AS name, g.fecha::text AS date,
                       g.estado::text AS status, coalesce(g.observacion, '') AS notes,
                       NULL::integer AS guide_id, NULL::integer AS collection_id,
                       NULL::numeric AS amount, NULL::numeric AS paid,
                       NULL::numeric AS pending, g.row_version
                FROM guia g JOIN agencias a ON a.id = g.agencia_id
                WHERE g.id = :record_id AND NOT a.eliminado AND {scope}
            """,
            "liquidations": f"""
                SELECT g.numero_guia AS code, a.nombre AS name, l.fecha::text AS date,
                       l.estado::text AS status, coalesce(l.observacion, '') AS notes,
                       g.id AS guide_id, c.id AS collection_id,
                       c.monto AS amount, c.monto_pagado AS paid,
                       c.monto_pendiente AS pending, c.estado::text AS collection_status, l.row_version
                FROM liquidaciones l JOIN guia g ON g.id = l.guia_id
                JOIN agencias a ON a.id = g.agencia_id
                LEFT JOIN cobranzas c ON c.liquidacion_id = l.id
                WHERE l.id = :record_id AND NOT a.eliminado AND {scope}
            """,
            "inventory": """
                SELECT p.codigo AS code, p.nombre AS name,
                       coalesce((SELECT max(m.fecha)::text FROM movimientos_inventario m
                                 WHERE m.producto_id = p.id), '') AS date,
                       p.estado::text AS status, coalesce(p.categoria, '') AS notes,
                       NULL::integer AS guide_id, NULL::integer AS collection_id,
                       NULL::numeric AS amount, NULL::numeric AS paid,
                       NULL::numeric AS pending
                FROM producto p WHERE p.id = :record_id AND NOT p.eliminado
            """,
        }
        lines = {
            "guides": """
                SELECT d.id, p.nombre AS label, d.cantidad, d.precio, d.porcentaje_cobro,
                       (SELECT dl.liquidacion_id FROM detalle_liquidaciones dl
                          JOIN liquidaciones l ON l.id = dl.liquidacion_id
                          WHERE dl.detalle_guia_id = d.id AND l.estado::text = 'LIQUIDADO') AS liquidacion_id,
                       count(*) OVER () AS total
                FROM detalle_guia d JOIN producto p ON p.id = d.producto_id
                WHERE d.guia_id = :record_id ORDER BY d.id
                LIMIT :size OFFSET :offset
            """,
            "liquidations": """
                SELECT d.id, coalesce(p.nombre, 'Product removed') AS label,
                       d.cantidad_vendida, d.cantidad_devuelta, d.total AS amount,
                       dg.precio, dg.porcentaje_cobro,
                       count(*) OVER () AS total
                FROM detalle_liquidaciones d
                LEFT JOIN detalle_guia dg ON dg.id = d.detalle_guia_id
                LEFT JOIN producto p ON p.id = dg.producto_id
                WHERE d.liquidacion_id = :record_id ORDER BY d.id
                LIMIT :size OFFSET :offset
            """,
            "inventory": """
                SELECT m.id, m.tipo::text AS label, m.cantidad, m.fecha::text AS date,
                       coalesce(m.observacion, '') AS notes,
                       m.detalle_guia_id, m.detalle_liquidacion_id,
                       count(*) OVER () AS total
                FROM movimientos_inventario m WHERE m.producto_id = :record_id
                ORDER BY m.fecha DESC, m.id DESC LIMIT :size OFFSET :offset
            """,
        }
        if kind not in parents:
            return None
        params = {"record_id": record_id, "user_id": user_id, "is_admin": is_admin,
                  "size": size, "offset": (page - 1) * size}
        parent = self.db.execute(text(parents[kind]), params).mappings().first()
        if parent is None:
            return None
        items = self.db.execute(text(lines[kind]), params).mappings().all()
        return parent, items

    def collection(self, collection_id: int, user_id: int, is_admin: bool, lock: bool = False):
        suffix = "FOR UPDATE OF c" if lock else ""
        return self.db.execute(text(f"""
            SELECT c.id, c.monto, c.monto_pagado, c.monto_pendiente,
                   c.estado, c.row_version, a.id AS agency_id, a.nombre AS agency_name
            FROM cobranzas c
            JOIN liquidaciones l ON l.id = c.liquidacion_id
            JOIN guia g ON g.id = l.guia_id
            JOIN agencias a ON a.id = g.agencia_id
            WHERE c.id = :collection_id AND NOT a.eliminado
              AND (:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                  WHERE s.user_id = :user_id AND s.agency_id = a.id))
            {suffix}
        """), {"collection_id": collection_id, "user_id": user_id,
               "is_admin": is_admin}).mappings().first()

    def agency_collections(self, agency_id: int):
        return self.db.execute(text("""
            SELECT c.id, c.estado, c.monto_pendiente
            FROM cobranzas c
            JOIN liquidaciones l ON l.id = c.liquidacion_id
            JOIN guia g ON g.id = l.guia_id
            WHERE g.agencia_id = :agency_id
            ORDER BY c.id DESC LIMIT 30
        """), {"agency_id": agency_id}).mappings().all()

    def collections(self, query: str, status: str, sort: str, page: int, size: int,
                    user_id: int, is_admin: bool) -> dict:
        order = self.COLLECTION_ORDERS[sort]
        records = self.db.execute(text(f"""
            WITH filtered AS (
                SELECT c.id, c.row_version, c.estado::text AS status,
                       c.monto, c.monto_pagado, c.monto_pendiente,
                       a.codigo AS agency_code, a.nombre AS agency_name,
                       g.numero_guia, l.fecha
                FROM cobranzas c
                JOIN liquidaciones l ON l.id = c.liquidacion_id
                JOIN guia g ON g.id = l.guia_id
                JOIN agencias a ON a.id = g.agencia_id
                WHERE NOT a.eliminado
                  AND (:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                      WHERE s.user_id = :user_id AND s.agency_id = a.id))
                  AND (:status = 'ALL' OR c.estado::text = :status)
                  AND (:query = '' OR a.codigo ILIKE :pattern OR a.nombre ILIKE :pattern
                       OR g.numero_guia ILIKE :pattern)
            ), summary AS (
                SELECT count(*) AS total,
                       coalesce(sum(CASE WHEN status = 'PENDIENTE'
                           THEN monto_pendiente ELSE 0 END), 0) AS pending_total
                FROM filtered
            )
            SELECT f.*, summary.total, summary.pending_total
            FROM summary
            LEFT JOIN LATERAL (
                SELECT * FROM filtered f ORDER BY {order}
                LIMIT :size OFFSET :offset
            ) f ON true
        """), {"query": query, "pattern": f"%{query}%", "status": status,
                "size": size, "offset": (page - 1) * size, "user_id": user_id,
                "is_admin": is_admin}).mappings().all()
        return {"rows": [row for row in records if row["id"] is not None],
                "total": records[0]["total"],
                "pending_total": records[0]["pending_total"]}

    def claim(self, user_id: int, view: str, event_id: str, request_hash: str):
        key = {"user_id": user_id, "view": view, "event_id": event_id}
        self.db.execute(text("""
            DELETE FROM aegis_event_claims
            WHERE user_id = :user_id AND view = :view AND event_id = :event_id
              AND expires_at < now()
        """), key)
        inserted = self.db.execute(text("""
            INSERT INTO aegis_event_claims(user_id, view, event_id, request_hash, expires_at)
            VALUES (:user_id, :view, :event_id, :request_hash, :expires_at)
            ON CONFLICT DO NOTHING RETURNING event_id
        """), {**key, "request_hash": request_hash,
               "expires_at": datetime.now(timezone.utc) + timedelta(hours=24)}).first()
        if inserted:
            return None
        return self.db.execute(text("""
            SELECT request_hash, result FROM aegis_event_claims
            WHERE user_id = :user_id AND view = :view AND event_id = :event_id
        """), key).mappings().one()

    def mark_collected(self, collection_id: int, amount):
        return self.db.execute(text("""
            UPDATE cobranzas SET monto_pagado = :amount, monto_pendiente = 0,
                estado = 'COBRADO' WHERE id = :collection_id
            RETURNING row_version, monto_pagado, monto_pendiente, estado
        """), {"collection_id": collection_id, "amount": amount}).mappings().one()

    def record_payment(self, collection_id: int, paid):
        return self.db.execute(text("""
            UPDATE cobranzas
            SET monto_pagado = :paid,
                monto_pendiente = monto - :paid,
                estado = CASE WHEN monto = :paid THEN 'COBRADO'::estadocobranza
                              ELSE 'PENDIENTE'::estadocobranza END
            WHERE id = :collection_id
            RETURNING row_version, monto_pagado, monto_pendiente, estado
        """), {"collection_id": collection_id, "paid": paid}).mappings().one()

    def store_result(self, user_id: int, view: str, event_id: str, result: dict):
        self.db.execute(text("""
            UPDATE aegis_event_claims SET result = CAST(:result AS json)
            WHERE user_id = :user_id AND view = :view AND event_id = :event_id
        """), {"user_id": user_id, "view": view, "event_id": event_id,
               "result": json.dumps(result)})
