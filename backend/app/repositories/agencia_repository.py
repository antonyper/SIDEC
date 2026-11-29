from sqlalchemy.orm import Session
from app.enums.estado_guia import EstadoGuia
from app.models.agencia import Agencia
from app.models.guia import Guia
from sqlalchemy import select

class AgenciaRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_all(self,
        nombre: str | None = None,
        propietario: str | None = None,
        estado: str | None = None,
    ) -> list[Agencia]:
        statement = select(Agencia).where(Agencia.eliminado.is_(False))
        if nombre:
            statement = statement.where(
                Agencia.nombre.ilike(f"%{nombre}%"))
        if propietario:
            statement = statement.where(
                Agencia.propietario.ilike(f"%{propietario}%"))
        if estado:
            statement = statement.where(
                Agencia.estado == estado)
        statement = statement.order_by(Agencia.nombre)

        return list(self.db.scalars(statement))
        

    def get_by_id(self, agencia_id: str) -> Agencia | None:
        statement = select(Agencia).where(Agencia.id == agencia_id)
        return self.db.scalar(statement)

    def create(self, agencia: Agencia) -> Agencia:
        self.db.add(agencia)
        self.db.commit()
        self.db.refresh(agencia)
        return agencia
    
    def update(
        self,
        agencia: Agencia,
    ) -> Agencia:
        self.db.commit()
        self.db.refresh(agencia)
        return agencia

    def eliminar(self, agencia: Agencia) -> None:
        agencia.eliminado = True
        self.db.commit()

    def numeros_guias_activas(self, agencia_id: int) -> list[str]:
        statement = (
            select(Guia.numero_guia)
            .where(
                Guia.agencia_id == agencia_id,
                Guia.estado.in_(
                    [EstadoGuia.EN_VENTA, EstadoGuia.PENDIENTE_LIQUIDACION, EstadoGuia.PARCIALMENTE_LIQUIDADA]
                ),
            )
            .order_by(Guia.numero_guia)
        )
        return list(self.db.scalars(statement))

    def generar_codigo(self) -> str:
        statement = (
            select(Agencia)
            .order_by(Agencia.id.desc())
        )
        last_agencia = self.db.scalar(statement)
        if last_agencia:
            last_id = int(last_agencia.codigo[1:])
            last_id = last_id + 1
        else:
            last_id = 1
        return f"A{last_id:03d}"

    # def update_agencia(self, agencia: Agencia) -> Agencia:
    #     self.db.commit()
    #     self.db.refresh(agencia)
    #     return agencia

    # def delete_agencia(self, agencia: Agencia) -> None:
    #     self.db.delete(agencia)
    #     self.db.commit()