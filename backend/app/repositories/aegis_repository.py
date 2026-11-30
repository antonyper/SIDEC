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

    def agency(self, agency_id: int, user_id: int, is_admin: bool):
        return self.db.execute(text("""
            SELECT a.id, a.codigo, a.nombre, a.agente, a.propietario,
                   a.telefono, a.direccion, a.ruta, a.estado, a.row_version
            FROM agencias a
            WHERE a.id = :agency_id AND NOT a.eliminado
              AND (:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                  WHERE s.user_id = :user_id AND s.agency_id = a.id))
        """), {"agency_id": agency_id, "user_id": user_id, "is_admin": is_admin}).mappings().first()

    def agencies(self, query: str, page: int, size: int, user_id: int, is_admin: bool):
        return self.db.execute(text("""
            SELECT a.id, a.codigo, a.nombre, a.estado, a.row_version,
                   count(*) OVER () AS total
            FROM agencias a
            WHERE NOT a.eliminado
              AND (:is_admin OR EXISTS (SELECT 1 FROM aegis_agency_access s
                  WHERE s.user_id = :user_id AND s.agency_id = a.id))
              AND (:query = '' OR a.nombre ILIKE :pattern OR a.codigo ILIKE :pattern)
            ORDER BY a.nombre, a.id
            LIMIT :size OFFSET :offset
        """), {"query": query, "pattern": f"%{query}%", "size": size,
               "offset": (page - 1) * size, "user_id": user_id, "is_admin": is_admin}).mappings().all()

    def catalog(self, view: str, query: str, page: int, size: int,
                user_id: int, is_admin: bool):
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
        }).mappings().all()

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

    def store_result(self, user_id: int, view: str, event_id: str, result: dict):
        self.db.execute(text("""
            UPDATE aegis_event_claims SET result = CAST(:result AS json)
            WHERE user_id = :user_id AND view = :view AND event_id = :event_id
        """), {"user_id": user_id, "view": view, "event_id": event_id,
               "result": json.dumps(result)})
