"""
Django settings for Rafiq (رفيق) Backend — Modular Monolith MVP v1.0.

Database configuration:
- Uses PostgreSQL automatically when DATABASE_URL is set (e.g. Docker Compose / Production).
- Falls back cleanly to local SQLite (db.sqlite3) when DATABASE_URL is unset for instant local execution.
"""
from datetime import timedelta
import os
from pathlib import Path
import dj_database_url

BASE_DIR = Path(__file__).resolve().parent.parent

# Lightweight .env loader for local development (checks backend/ and repo root .env & .env.local)
for _env_file in (
    BASE_DIR / ".env",
    BASE_DIR / ".env.local",
    BASE_DIR.parent / ".env",
    BASE_DIR.parent / ".env.local",
):
    if _env_file.exists():
        for _raw_line in _env_file.read_text(encoding="utf-8").splitlines():
            _line = _raw_line.strip()
            if not _line or _line.startswith("#") or "=" not in _line:
                continue
            _k, _v = _line.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.strip().strip('"').strip("'"))

SECRET_KEY = os.environ.get(
    "DJANGO_SECRET_KEY",
    "rafiq-dev-secret-key-change-in-production-9f8e7d6c5b4a3210",
)

DEBUG = os.environ.get("DJANGO_DEBUG", "True").lower() in ("1", "true", "yes")

ALLOWED_HOSTS = [
    h.strip()
    for h in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,testserver").split(",")
    if h.strip()
]

# Application definition — Modular Monolith (8 Domain Apps + common utilities)
INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third-party apps
    "corsheaders",
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "drf_spectacular",
    # Rafiq modular domain apps
    "apps.common",
    "apps.accounts",
    "apps.groups",
    "apps.goals",
    "apps.tracking",
    "apps.daily_review",
    "apps.points",
    "apps.reminders",
    "apps.notifications",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

# Database: PostgreSQL via DATABASE_URL with automatic SQLite local fallback
import sys as _sys

DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
if "test" in _sys.argv and not os.environ.get("USE_REMOTE_TEST_DB"):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "test_db.sqlite3",
        }
    }
elif DATABASE_URL:
    _pg_config = dj_database_url.parse(
        DATABASE_URL,
        conn_max_age=0 if "-pooler." in DATABASE_URL else 600,
        conn_health_checks=True,
    )
    if "-pooler." in DATABASE_URL:
        _pg_config["DISABLE_SERVER_SIDE_CURSORS"] = True
    DATABASES = {"default": _pg_config}
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 8},
    },
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# Internationalization & Timezone
# Timestamps are stored in UTC; logical days & 12-hour grace windows are computed per Group timezone.
LANGUAGE_CODE = "ar"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

DEFAULT_FALLBACK_TIMEZONE = os.environ.get("DEFAULT_TIMEZONE", "Africa/Cairo")
DAILY_REVIEW_GRACE_HOURS = 12

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# CORS Configuration for Next.js Frontend
CORS_ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.environ.get(
        "CORS_ALLOWED_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]
CORS_ALLOW_CREDENTIALS = True

# Django REST Framework
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_PAGINATION_CLASS": "apps.common.pagination.StandardResultsSetPagination",
    "PAGE_SIZE": 25,
}

# JWT Configuration
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(hours=2),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=14),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": True,
    "AUTH_HEADER_TYPES": ("Bearer",),
}

# OpenAPI / Swagger UI Documentation
SPECTACULAR_SETTINGS = {
    "TITLE": "رفيق (Rafiq) REST API",
    "DESCRIPTION": (
        "منصة للصحبة الصالحة والمتابعة اليومية للعبادات — "
        "Modular Monolith مبني باستخدام Django REST Framework مع خصوصية مدمجة (Privacy by Design)."
    ),
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "COMPONENT_SPLIT_REQUEST": True,
    "ENUM_NAME_OVERRIDES": {
        "GroupInvitationStatusEnum": "apps.groups.models.GroupInvitation.Status",
        "PrayerStatusEnum": "apps.tracking.models.PrayerStatus",
        "CompletionStatusEnum": "apps.tracking.models.QuranRecord.Status",
        "AdhkarRecordStatusEnum": "apps.tracking.models.AdhkarRecord.Status",
        "DailyReviewStatusEnum": "apps.daily_review.models.DailyReview.Status",
        "GoalCategoryEnum": "apps.goals.models.GoalDefinition.Category",
        "AdhkarCategoryEnum": "apps.tracking.models.AdhkarCategory",
    },
}
