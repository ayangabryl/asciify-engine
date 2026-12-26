# Image files to grids through Pillow (`pip install asciify-engine[image]`).
from .blocks import LAYOUT, to_block_grid
from .grid import to_ascii_grid


def image_pixels(image):
    """A path, a file object or a PIL image as RGBA pixels ({'data', 'width', 'height', 'channels'}), turned upright by its
    EXIF orientation, the first frame of an animation."""
    try:
        from PIL import Image, ImageOps
    except ImportError as error:  # pragma: no cover
        raise ImportError('Reading images needs Pillow: pip install "asciify-engine[image]"') from error
    if not isinstance(image, Image.Image):
        image = Image.open(image)
    if getattr(image, 'is_animated', False):
        image.seek(0)
    image = ImageOps.exif_transpose(image).convert('RGBA')
    return {'data': image.tobytes(), 'width': image.width, 'height': image.height, 'channels': 4}


def image_to_grid(image, **options):
    """`to_ascii_grid` for an image file or a PIL image; with `mode` 'braille', 'half', 'quad', 'sextant' or 'octant',
    routes to `to_block_grid`."""
    pixels = image_pixels(image)
    if options.get('mode') in LAYOUT:
        return to_block_grid(pixels, **options)
    return to_ascii_grid(pixels, **options)
