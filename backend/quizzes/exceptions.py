from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler


class DomainError(Exception):
    """Base domain exception translated into standard HTTP status codes."""

    status_code = status.HTTP_400_BAD_REQUEST

    def __init__(self, message: str, *, code: str | None = None, details: dict | None = None):
        super().__init__(message)
        self.message = message
        self.code = code or "domain_error"
        self.details = details or {}


class NotFoundError(DomainError):
    status_code = status.HTTP_404_NOT_FOUND


class ConflictError(DomainError):
    status_code = status.HTTP_409_CONFLICT


class ValidationDomainError(DomainError):
    status_code = status.HTTP_422_UNPROCESSABLE_ENTITY


class ExternalServiceError(DomainError):
    status_code = status.HTTP_502_BAD_GATEWAY


class UnauthorizedError(DomainError):
    status_code = status.HTTP_401_UNAUTHORIZED


class ForbiddenError(DomainError):
    status_code = status.HTTP_403_FORBIDDEN


def custom_exception_handler(exc, context):
    if isinstance(exc, DomainError):
        payload = {"error": exc.message, "code": exc.code}
        if exc.details:
            payload.update(exc.details)
        return Response(payload, status=exc.status_code)

    response = exception_handler(exc, context)
    if response is not None and isinstance(response.data, dict):
        if "detail" in response.data and "error" not in response.data:
            response.data = {"error": str(response.data["detail"]), "details": response.data}
    return response
