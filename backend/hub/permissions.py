from rest_framework.permissions import BasePermission


class IsMember(BasePermission):
    message = "Please sign in."

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and u.status == "active")


class IsStaff(BasePermission):
    message = "Staff only."

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and u.is_staff and u.status == "active")


class IsSuperAdmin(BasePermission):
    message = "Only the super admin can do this."

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and u.is_super_admin and u.status == "active")


def feature(key):
    """Permission class: staff admin with access to a feature (super admin always passes)."""

    class _Feature(BasePermission):
        message = "You don't have access to this section. Ask your super admin."

        def has_permission(self, request, view):
            u = request.user
            return bool(u and u.is_authenticated and u.has_feature(key))

    _Feature.__name__ = f"Feature_{key}"
    return _Feature
