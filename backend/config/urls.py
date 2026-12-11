"""Root URL configuration for Rafiq Backend (API v1 + OpenAPI Docs + Admin)."""
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularRedocView,
    SpectacularSwaggerView,
)

from apps.common.views import health_check

urlpatterns = [
    path("", health_check, name="root-health"),
    path("api/v1/health/", health_check, name="api-health"),
    path("admin/", admin.site.urls),
    # OpenAPI 3 Schema & Interactive Docs
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    path("api/redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
    # Modular Domain APIs (v1)
    path("api/v1/", include("apps.accounts.urls")),
    path("api/v1/groups/", include("apps.groups.urls")),
    path("api/v1/goals/", include("apps.goals.urls")),
    path("api/v1/tracking/", include("apps.tracking.urls")),
    path("api/v1/daily-review/", include("apps.daily_review.urls")),
    path("api/v1/points/", include("apps.points.urls")),
    path("api/v1/reminders/", include("apps.reminders.urls")),
    path("api/v1/notifications/", include("apps.notifications.urls")),
]
