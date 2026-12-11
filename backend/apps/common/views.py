from django.db import connection
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response


@extend_schema(
    tags=["Health"],
    summary="فحص حالة الخادم ومعمارية النظام",
    responses={200: OpenApiTypes.OBJECT},
)
@api_view(["GET"])
@permission_classes([AllowAny])
def health_check(request):
    """Health & architecture overview endpoint for Rafiq Backend."""
    db_engine = connection.settings_dict.get("ENGINE", "")
    return Response(
        {
            "status": "ok",
            "service": "Rafiq Backend API (رفيق)",
            "version": "1.0.0",
            "architecture": "Modular Monolith (Django REST Framework)",
            "database_backend": "postgresql" if "postgresql" in db_engine else "sqlite",
            "principle": "نتعاون على الطاعة، ونذكر بعضنا بالآخرة، ونساعد بعضنا على الاستمرار",
            "docs": {
                "swagger": "/api/docs/",
                "redoc": "/api/redoc/",
                "openapi_schema": "/api/schema/",
            },
        }
    )
