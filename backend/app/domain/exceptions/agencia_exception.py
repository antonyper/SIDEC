from app.domain.exceptions.base_exception import BusinessException
from fastapi import status

class AgenciaNotFoundException(BusinessException):
    """Exception raised when an agency is not found."""
    
    def __init__(self):
        message = f"La agencia no existe."
        super().__init__(message, status_code=status.HTTP_404_NOT_FOUND)

class AgenciaCodigoDuplicadoException(BusinessException):
    """Exception raised when an agency with the same code already exists."""

    def __init__(self, codigo: str):
        message = f"Ya existe una agencia con el código '{codigo}'."
        super().__init__(message, status_code=status.HTTP_400_BAD_REQUEST)

class AgenciaConGuiaActivaException(BusinessException):
    """Exception raised when trying to delete an agency referenced by an active guía."""

    def __init__(self, numeros_guia: list[str]):
        lista = ", ".join(numeros_guia)
        message = (
            f"No se puede eliminar: la agencia tiene guías en venta, pendientes o parcialmente "
            f"liquidadas ({lista}). Anula o liquida esas guías primero."
        )
        super().__init__(message, status_code=status.HTTP_400_BAD_REQUEST)
