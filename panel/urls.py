from django.conf import settings
from django.urls import path
from django.views.static import serve

from captura import views

urlpatterns = [
    path("config.json", views.config),
    path("api/lecturas", views.lecturas),
    path("api/captura", views.captura),
    # La misma página que se publica en GitHub Pages
    path("", serve, {"path": "index.html", "document_root": settings.WEB_DIR}),
    path("<path:path>", serve, {"document_root": settings.WEB_DIR}),
]
