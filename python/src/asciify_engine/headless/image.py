# Image files to grids through Pillow (`pip install asciify-engine[image]`).
from typing import Any, Dict, List, Optional

from .blocks import LAYOUT, to_block_grid
from .grid import to_ascii_grid


def _require_pillow():
    try:
        from PIL import Image, ImageOps, ImageSequence
    except ImportError as error:  # pragma: no cover
        raise ImportError('Reading images needs Pillow: pip install "asciify-engine[image]"') from error
    return Image, ImageOps, ImageSequence


def image_pixels(image: Any) -> Dict[str, Any]:
    """A path, a file object or a PIL image as RGBA pixels ({'data', 'width', 'height', 'channels'}), turned upright by its
    EXIF orientation, the first frame of an animation."""
    Image, ImageOps, _ = _require_pillow()
    if not isinstance(image, Image.Image):
        image = Image.open(image)
    if getattr(image, 'is_animated', False):
        image.seek(0)
    image = ImageOps.exif_transpose(image).convert('RGBA')
    return {'data': image.tobytes(), 'width': image.width, 'height': image.height, 'channels': 4}


def image_frames(image: Any, *, max_frames: Optional[int] = None) -> List[Dict[str, Any]]:
    """Reads all frames from a multi-frame animated GIF/APNG/WebP (or 1 frame for a still image) via Pillow.
    Returns a list of `{'data', 'width', 'height', 'channels', 'delay_ms'}` pixel dicts ready for `to_ascii_grid`
    or `to_block_grid`."""
    Image, ImageOps, ImageSequence = _require_pillow()
    if not isinstance(image, Image.Image):
        image = Image.open(image)
    limit = None if max_frames is None else max(1, int(max_frames))
    n_frames = getattr(image, 'n_frames', 1)
    is_anim = bool(getattr(image, 'is_animated', False)) or n_frames > 1
    out: List[Dict[str, Any]] = []
    if not is_anim:
        rgba = ImageOps.exif_transpose(image).convert('RGBA')
        raw_dur = image.info.get('duration', 100)
        delay_ms = int(raw_dur) if isinstance(raw_dur, (int, float)) and raw_dur > 0 else 100
        out.append({'data': rgba.tobytes(), 'width': rgba.width, 'height': rgba.height, 'channels': 4, 'delay_ms': delay_ms})
        return out
    default_dur = image.info.get('duration', 100)
    for frame in ImageSequence.Iterator(image):
        raw_dur = frame.info.get('duration', default_dur)
        delay_ms = int(raw_dur) if isinstance(raw_dur, (int, float)) and raw_dur > 0 else 100
        rgba = frame.convert('RGBA')
        out.append({'data': rgba.tobytes(), 'width': rgba.width, 'height': rgba.height, 'channels': 4, 'delay_ms': delay_ms})
        if limit is not None and len(out) >= limit:
            break
    return out


def image_to_grid(image: Any, **options):
    """`to_ascii_grid` for an image file or a PIL image; with `mode` 'braille', 'half', 'quad', 'sextant' or 'octant',
    routes to `to_block_grid`."""
    pixels = image_pixels(image)
    if options.get('mode') in LAYOUT:
        return to_block_grid(pixels, **options)
    return to_ascii_grid(pixels, **options)


__all__ = ('image_frames', 'image_pixels', 'image_to_grid')
