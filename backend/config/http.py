import uuid

from django.http import JsonResponse
from django.utils.cache import add_never_cache_headers
from rest_framework.pagination import PageNumberPagination
from rest_framework.views import exception_handler


def request_context(get_response):
    def dispatch(request):
        request.request_id = uuid.uuid4()
        response = get_response(request)
        response["X-Request-ID"] = str(request.request_id)
        add_never_cache_headers(response)
        return response

    return dispatch


def csrf_failure(request, reason=""):
    return JsonResponse(
        {
            "detail": "Refresh and retry.",
            "code": "csrf_failed",
            "requestId": str(request.request_id),
        },
        status=403,
    )


def api_error(exc, context):
    response = exception_handler(exc, context)
    if response is None:
        return None
    payload = response.data
    response.data = {
        "requestId": str(context["request"].request_id),
        "code": getattr(exc, "default_code", "error"),
    }
    if isinstance(payload, dict) and "detail" in payload:
        response.data["detail"] = str(payload["detail"])
    else:
        response.data.update(detail="Check the submitted fields.", fields=payload)
    return response


class Pagination(PageNumberPagination):
    page_size_query_param = "page_size"
    max_page_size = 100
