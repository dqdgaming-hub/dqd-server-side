from django.urls import include, path

from hub.views.posters import poster_share_page
from hub.views.public import share_page, sitemap

urlpatterns = [
    path("api/", include("hub.urls")),
    path("share/p/<slug:slug>", poster_share_page),
    path("share/<str:kind>/<uuid:pk>", share_page),
    path("sitemap.xml", sitemap),
]
