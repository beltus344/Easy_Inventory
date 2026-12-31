import uuid

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models
from django.db.models.functions import Lower, Trim


class UserManager(BaseUserManager):
    def create_user(self, email, password=None, **fields):
        if not email or not email.strip():
            raise ValueError("Email required.")
        user = self.model(email=email, **fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password, **fields):
        if not password:
            raise ValueError("A password is required.")
        return self.create_user(email, password, is_staff=True, is_superuser=True, **fields)


class User(AbstractBaseUser, PermissionsMixin):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True)
    display_name = models.CharField(max_length=120)
    is_staff = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    auth_epoch = models.PositiveBigIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = UserManager()
    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["display_name"]

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(email=Lower(Trim("email"))) & ~models.Q(email=""),
                name="canonical_user_email",
            ),
        ]
        permissions = [
            ("manage_access", "Manage delegated users and locations"),
            ("use_dashboard", "View business home"),
            ("self_service", "View own employee home"),
            ("select_location", "Select assigned locations"),
            ("catalog_read", "View catalog"),
            ("catalog_write", "Create and edit catalog records"),
            ("catalog_archive", "Archive catalog records"),
            ("price_write", "Set catalog prices"),
            ("cost_read", "View purchase price references"),
            ("catalog_import", "Import catalog records"),
            ("catalog_export", "Export catalog records"),
            ("customer_read", "View customers"),
            ("customer_write", "Manage customers"),
            ("supplier_read", "View suppliers"),
            ("supplier_write", "Manage suppliers"),
            ("command_read", "Review own command outcomes"),
            ("master_audit", "Review master data audit"),
            ("chart_read", "Read the chart of accounts"),
            ("chart_write", "Manage the chart of accounts"),
            ("period_read", "View financial years and periods"),
            ("period_write", "Create and close accounting periods"),
            ("journal_read", "View branch journal drafts"),
            ("journal_write", "Prepare branch journal drafts"),
            ("document_read", "View branch billing drafts"),
            ("document_write", "Prepare branch billing drafts"),
            ("document_settings", "Manage document presentation"),
            ("series_manage", "Configure inactive number series"),
            ("stock_read", "Read assigned stock and movements"),
            ("stock_adjust", "Open and adjust stock with a reason"),
            ("stock_count", "Submit physical counts"),
            ("stock_reconcile", "Reconcile independent counts"),
            ("stock_dispose", "Release, quarantine, damage and physically write off stock"),
            ("transfer_request", "Request and dispatch transfers"),
            ("transfer_approve", "Approve independent transfers"),
            ("transfer_receive", "Receive transfers"),
            ("purchase_read", "Read orders and deliveries"),
            ("purchase_submit", "Submit purchase orders"),
            ("purchase_approve", "Approve independent purchase orders"),
            ("purchase_receive", "Record purchase deliveries"),
            ("finance_audit", "Review financial configuration and draft events"),
            ("pos_use", "Operate an assigned register"),
            ("pos_shift", "Open and close own shifts"),
            ("pos_cart", "Hold and resume own carts"),
            ("pos_checkout", "Settle eligible retail sales"),
            ("pos_cash", "Record drawer deposits and withdrawals"),
            ("pos_adjust", "Request drawer adjustments"),
            ("pos_review", "Review shifts and drawer adjustments"),
            ("sales_read", "View scoped sales"),
            ("payments_read", "View scoped payment allocations"),
            ("return_request", "Request complete sale returns"),
            ("return_review", "Approve independent returns"),
            ("refund_cash", "Authorize full cash refunds"),
            ("terminal_context", "Use authorized terminal context"),
        ]

    def save(self, *args, **kwargs):
        self.email = self.email.strip().lower()
        super().save(*args, **kwargs)


class LoginEvent(models.Model):
    user = models.ForeignKey(User, null=True, on_delete=models.PROTECT)
    request_id = models.UUIDField()
    action = models.CharField(max_length=32)
    identity_tag = models.CharField(max_length=64)
    origin_tag = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["identity_tag", "action", "created_at"]),
            models.Index(fields=["origin_tag", "action", "created_at"]),
        ]

    def __str__(self):
        return f"{self.action} ({self.request_id})"
