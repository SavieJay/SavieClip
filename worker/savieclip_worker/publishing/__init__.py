from .base import Adapter
from .meta import FacebookAdapter, InstagramAdapter
from .test_platform import TestAdapter
from .tiktok import TikTokAdapter
from .x import XAdapter
from .youtube import YouTubeAdapter

ADAPTERS: dict[str, Adapter] = {
    a.platform: a
    for a in (TestAdapter(), YouTubeAdapter(), TikTokAdapter(), FacebookAdapter(), InstagramAdapter(), XAdapter())
}
