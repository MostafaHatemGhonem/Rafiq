from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.serializers import (
    ChangePasswordSerializer,
    LoginSerializer,
    LogoutSerializer,
    RegisterSerializer,
    UserMeSerializer,
    issue_jwt_pair_for_user,
)
from apps.accounts.services import register_user, update_user_account_and_profile


class RegisterAPIView(APIView):
    """Create a new Rafiq user account and return JWT access/refresh tokens."""

    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["Accounts & Auth"],
        summary="إنشاء حساب جديد",
        request=RegisterSerializer,
        responses={201: OpenApiTypes.OBJECT},
    )
    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = register_user(**serializer.validated_data)
        tokens = issue_jwt_pair_for_user(user)
        return Response(
            {
                "user": UserMeSerializer(user).data,
                "tokens": tokens,
            },
            status=status.HTTP_201_CREATED,
        )


class LoginAPIView(APIView):
    """Authenticate using email or username + password and return JWT tokens."""

    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["Accounts & Auth"],
        summary="تسجيل الدخول بالبريد أو اسم المستخدم",
        request=LoginSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        tokens = issue_jwt_pair_for_user(user)
        return Response(
            {
                "user": UserMeSerializer(user).data,
                "tokens": tokens,
            },
            status=status.HTTP_200_OK,
        )


class LogoutAPIView(APIView):
    """Blacklist the provided JWT refresh token to terminate the session."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Accounts & Auth"],
        summary="تسجيل الخروج وإبطال رمز التحديث",
        request=LogoutSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request):
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            token = RefreshToken(serializer.validated_data["refresh"])
            token.blacklist()
        except TokenError:
            return Response(
                {"detail": "رمز التحديث غير صالح أو منتهي الصلاحية."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response({"detail": "تم تسجيل الخروج بنجاح."}, status=status.HTTP_200_OK)


class MeAPIView(APIView):
    """Retrieve or update the authenticated user's profile and privacy settings."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Accounts & Auth"],
        summary="عرض بيانات الحساب والملف الشخصي",
        responses={200: UserMeSerializer},
    )
    def get(self, request):
        return Response(UserMeSerializer(request.user).data)

    @extend_schema(
        tags=["Accounts & Auth"],
        summary="تحديث الملف الشخصي وإعدادات الخصوصية",
        request=UserMeSerializer,
        responses={200: UserMeSerializer},
    )
    def patch(self, request):
        serializer = UserMeSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated_user = update_user_account_and_profile(
            user=request.user,
            validated_data=serializer.validated_data,
        )
        return Response(UserMeSerializer(updated_user).data)


class ChangePasswordAPIView(APIView):
    """Change the authenticated user's password."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Accounts & Auth"],
        summary="تغيير كلمة المرور",
        request=ChangePasswordSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request):
        serializer = ChangePasswordSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password", "updated_at"])
        return Response({"detail": "تم تحديث كلمة المرور بنجاح."}, status=status.HTTP_200_OK)
