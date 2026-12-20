from django.urls import include, path

from hub.views.public import share_page, sitemap

urlpatterns = [
    path("api/", include("hub.urls")),
    path("share/<str:kind>/<uuid:pk>", share_page),
    path("sitemap.xml", sitemap),
]
