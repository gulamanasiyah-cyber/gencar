import os
import shutil
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

BASE_DIR = r"C:\Users\maula\Documents\Personal Files\programming\personal\gencar-cloudflare"
SS_DIR = os.path.join(BASE_DIR, "docs", "screenshots")
FRAMED_DIR = os.path.join(SS_DIR, "_framed")
LOGO_PATH = os.path.join(BASE_DIR, "frontend", "public", "logos", "gencar.png")
AVATARS_DIR = os.path.join(BASE_DIR, "frontend", "public", "avatars")
ACH_DIR = os.path.join(BASE_DIR, "frontend", "public", "achievements")
OUT_PPTX = os.path.join(BASE_DIR, "docs", "GENCAR-v2-Presentasi-Fitur.pptx")
DOWNLOADS_PPTX = r"C:\Users\maula\Downloads\GENCAR-v2-Presentasi-Fitur.pptx"

os.makedirs(FRAMED_DIR, exist_ok=True)

# ── Palette (GENCAR Warm Earth) ──
C_DARK        = RGBColor(0x1B, 0x0F, 0x0A)
C_DARK_CARD   = RGBColor(0x2B, 0x18, 0x10)
C_DARK_LINE   = RGBColor(0x47, 0x2C, 0x20)
C_CREAM       = RGBColor(0xFD, 0xF8, 0xF4)
C_WHITE       = RGBColor(0xFF, 0xFF, 0xFF)
C_PRIMARY     = RGBColor(0xD0, 0x38, 0x04)
C_AMBER       = RGBColor(0xD9, 0x77, 0x06)
C_TEAL        = RGBColor(0x0F, 0x76, 0x6E)
C_TINT        = RGBColor(0xFF, 0xF1, 0xEB)
C_BORDER      = RGBColor(0xE8, 0xD8, 0xC8)
C_TEXT        = RGBColor(0x1F, 0x14, 0x0E)
C_MUTED       = RGBColor(0x6B, 0x53, 0x44)
C_LIGHT_MUTED = RGBColor(0xC9, 0xB5, 0xA6)

FONT = "Segoe UI"
TOTAL_SLIDES = 22


def load_pil_font(size, bold=False):
    candidates = [
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
    ]
    for p in candidates:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def frame_desktop(filename, max_w=1500, radius=18, dark_bg=False):
    src = os.path.join(SS_DIR, filename)
    out = os.path.join(FRAMED_DIR, f"{'dk_' if dark_bg else ''}{filename}")
    im = Image.open(src).convert("RGBA")
    if im.width > max_w:
        ratio = max_w / im.width
        im = im.resize((max_w, int(im.height * ratio)), Image.LANCZOS)

    w, h = im.size
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, fill=255)
    rounded = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    rounded.paste(im, (0, 0), mask)

    border_col = (90, 62, 48, 220) if dark_bg else (224, 206, 190, 255)
    ImageDraw.Draw(rounded).rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, outline=border_col, width=3)

    pad = 22
    canvas = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    shadow = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    shadow_alpha = 110 if dark_bg else 45
    ImageDraw.Draw(shadow).rounded_rectangle(
        (pad, pad + 6, pad + w, pad + h + 6), radius=radius, fill=(20, 10, 5, shadow_alpha)
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(11))
    canvas.alpha_composite(shadow)
    canvas.alpha_composite(rounded, (pad, pad))
    canvas.save(out, "PNG")
    return out, canvas.size


def frame_phone(filename, max_h=1150):
    src = os.path.join(SS_DIR, filename)
    out = os.path.join(FRAMED_DIR, f"phone_{filename}")
    im = Image.open(src).convert("RGBA")
    if im.height > max_h:
        ratio = max_h / im.height
        im = im.resize((int(im.width * ratio), max_h), Image.LANCZOS)

    w, h = im.size
    bezel = 22
    top_extra = 20
    fw, fh = w + bezel * 2, h + bezel * 2 + top_extra
    pad = 24
    canvas = Image.new("RGBA", (fw + pad * 2, fh + pad * 2), (0, 0, 0, 0))

    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        (pad, pad + 8, pad + fw, pad + fh + 8), radius=48, fill=(10, 5, 2, 110)
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(14))
    canvas.alpha_composite(shadow)

    body = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
    d = ImageDraw.Draw(body)
    d.rounded_rectangle((0, 0, fw - 1, fh - 1), radius=46, fill=(28, 22, 19, 255), outline=(92, 72, 60, 255), width=3)
    d.rounded_rectangle((fw // 2 - 42, 14, fw // 2 + 42, 22), radius=4, fill=(68, 56, 48, 255))

    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=28, fill=255)
    body.paste(im, (bezel, bezel + top_extra), mask)

    canvas.alpha_composite(body, (pad, pad))
    canvas.save(out, "PNG")
    return out, canvas.size


def build_avatar_showcase():
    """Render a crisp 4x4 grid of real Genta (Cowok) & Cahya (Cewek) avatars from frontend/public/avatars."""
    items = [
        ("genta-base.webp", "Genta Base", "Gratis"),
        ("caya-base.webp", "Cahya Base", "Gratis"),
        ("genta-sport.webp", "Atlet", "Hobi Olahraga"),
        ("caya-chef.webp", "Chef", "Hobi Kuliner"),
        ("genta-music.webp", "Musisi", "Hobi Musik"),
        ("caya-reading.webp", "Kutu Buku", "Hobi Literasi"),
        ("genta-gamer.webp", "Gamer", "Hobi Gaming"),
        ("caya-teknisi.webp", "Teknisi", "Hobi Teknologi"),
        ("genta-ninja.webp", "Ninja", "Streak 10×"),
        ("caya-astro.webp", "Astronot", "Streak 20×"),
        ("genta-robot.webp", "Robot", "Streak 40×"),
        ("caya-cleopatra.webp", "Cleopatra", "Streak 75×"),
        ("genta-raja.webp", "Raja", "Streak 100×"),
        ("caya-ratu.webp", "Ratu", "Streak 100×"),
        ("genta-gatotkaca.webp", "Gatotkaca", "Legenda Waktu"),
        ("caya-srikandi.webp", "Srikandi", "Legenda Waktu"),
    ]
    cols, rows = 4, 4
    cell_w, cell_h = 260, 240
    gap = 18
    pad = 24
    W = pad * 2 + cols * cell_w + (cols - 1) * gap
    H = pad * 2 + rows * cell_h + (rows - 1) * gap
    canvas = Image.new("RGBA", (W, H), (255, 255, 255, 255))
    draw = ImageDraw.Draw(canvas)
    f_title = load_pil_font(20, bold=True)
    f_sub = load_pil_font(15, bold=False)

    for idx, (fn, label, sub) in enumerate(items):
        r, c = divmod(idx, cols)
        x = pad + c * (cell_w + gap)
        y = pad + r * (cell_h + gap)
        bg_col = (255, 248, 243, 255) if fn.startswith("genta") else (255, 243, 247, 255)
        bd_col = (232, 216, 200, 255)
        draw.rounded_rectangle((x, y, x + cell_w, y + cell_h), radius=18, fill=bg_col, outline=bd_col, width=2)
        p = os.path.join(AVATARS_DIR, fn)
        if os.path.exists(p):
            av = Image.open(p).convert("RGBA")
            av.thumbnail((156, 156), Image.LANCZOS)
            ax = x + (cell_w - av.width) // 2
            ay = y + 12 + (156 - av.height) // 2
            canvas.alpha_composite(av, (ax, ay))
        draw.text((x + cell_w // 2, y + 178), label, font=f_title, fill=(31, 20, 14, 255), anchor="mt")
        draw.text((x + cell_w // 2, y + 206), sub, font=f_sub, fill=(138, 102, 80, 255), anchor="mt")

    out = os.path.join(FRAMED_DIR, "avatar_showcase.png")
    canvas.save(out, "PNG")
    return out, canvas.size


def build_trophy_showcase():
    """Render a crisp 5x3 grid of real Achievement illustrations from frontend/public/achievements."""
    items = [
        ("kehadiran_1.webp", "Langkah Pertama", "Kehadiran · 1×"),
        ("kehadiran_25.webp", "Rajin Hadir", "Kehadiran · 25×"),
        ("kehadiran_100.webp", "Centurion", "Kehadiran · 100×"),
        ("kehadiran_200.webp", "Master 200×", "Mythic"),
        ("streak_5.webp", "Menyala 5×", "Streak"),
        ("streak_20.webp", "On Fire 20×", "Streak"),
        ("streak_75.webp", "Tak Terbendung", "Streak · 75×"),
        ("streak_100.webp", "Dewa Streak", "Mythic · 100×"),
        ("zero_telat_50.webp", "Tepat Waktu 50×", "Ketepatan"),
        ("legenda_waktu.webp", "Legenda Waktu", "Ketepatan"),
        ("tingkat_daerah.webp", "Pejuang Daerah", "Kegiatan"),
        ("penjelajah.webp", "Penjelajah", "Kegiatan"),
        ("hobi_olahraga.webp", "Hobi Olahraga", "Profil & Hobi"),
        ("hobi_teknologi.webp", "Hobi Teknologi", "Profil & Hobi"),
        ("avatar_legend.webp", "Avatar Legend", "Profil · Epic"),
    ]
    cols, rows = 5, 3
    cell_w, cell_h = 250, 235
    gap = 16
    pad = 22
    W = pad * 2 + cols * cell_w + (cols - 1) * gap
    H = pad * 2 + rows * cell_h + (rows - 1) * gap
    canvas = Image.new("RGBA", (W, H), (255, 255, 255, 255))
    draw = ImageDraw.Draw(canvas)
    f_title = load_pil_font(19, bold=True)
    f_sub = load_pil_font(14, bold=False)

    for idx, (fn, label, sub) in enumerate(items):
        r, c = divmod(idx, cols)
        x = pad + c * (cell_w + gap)
        y = pad + r * (cell_h + gap)
        draw.rounded_rectangle((x, y, x + cell_w, y + cell_h), radius=18, fill=(253, 248, 244, 255), outline=(232, 216, 200, 255), width=2)
        p = os.path.join(ACH_DIR, fn)
        if os.path.exists(p):
            tr = Image.open(p).convert("RGBA")
            tr.thumbnail((148, 148), Image.LANCZOS)
            ax = x + (cell_w - tr.width) // 2
            ay = y + 12 + (148 - tr.height) // 2
            canvas.alpha_composite(tr, (ax, ay))
        draw.text((x + cell_w // 2, y + 172), label, font=f_title, fill=(31, 20, 14, 255), anchor="mt")
        draw.text((x + cell_w // 2, y + 200), sub, font=f_sub, fill=(208, 56, 4, 255), anchor="mt")

    out = os.path.join(FRAMED_DIR, "trophy_showcase.png")
    canvas.save(out, "PNG")
    return out, canvas.size


def add_bg(slide, color):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_rect(slide, x, y, w, h, fill_color, border_color=None, border_pt=1.0, rounded=False):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    sh = slide.shapes.add_shape(shape_type, Inches(x), Inches(y), Inches(w), Inches(h))
    if rounded:
        sh.adjustments[0] = 0.06
    sh.fill.solid()
    sh.fill.fore_color.rgb = fill_color
    if border_color:
        sh.line.color.rgb = border_color
        sh.line.width = Pt(border_pt)
    else:
        sh.line.fill.background()
    return sh


def add_pill(slide, x, y, text, bg_color=C_TINT, text_color=C_PRIMARY, width=None):
    w = width if width else max(1.35, len(text) * 0.088 + 0.44)
    sh = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(0.30))
    sh.adjustments[0] = 0.5
    sh.fill.solid()
    sh.fill.fore_color.rgb = bg_color
    sh.line.fill.background()
    tf = sh.text_frame
    tf.word_wrap = False
    tf.margin_left = Inches(0.12)
    tf.margin_right = Inches(0.12)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = text.upper()
    r.font.name = FONT
    r.font.size = Pt(8.5)
    r.font.bold = True
    r.font.color.rgb = text_color
    return sh


def add_text(slide, x, y, w, h, text, size=11, bold=False, color=C_TEXT, align=PP_ALIGN.LEFT, line_spacing=1.2):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.02)
    tf.margin_right = Inches(0.02)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = line_spacing
    r = p.add_run()
    r.text = text
    r.font.name = FONT
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.color.rgb = color
    return tb


def add_bullets(slide, x, y, w, h, items, size=10.2, color=C_TEXT, accent=C_PRIMARY, spacing=7):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.02)
    tf.margin_right = Inches(0.02)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    for i, item in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.space_after = Pt(spacing)
        p.line_spacing = 1.20
        r_dot = p.add_run()
        r_dot.text = "▸ "
        r_dot.font.name = FONT
        r_dot.font.size = Pt(size)
        r_dot.font.bold = True
        r_dot.font.color.rgb = accent

        if isinstance(item, tuple):
            lead, desc = item
            r1 = p.add_run()
            r1.text = lead + " — "
            r1.font.name = FONT
            r1.font.size = Pt(size)
            r1.font.bold = True
            r1.font.color.rgb = color
            r2 = p.add_run()
            r2.text = desc
            r2.font.name = FONT
            r2.font.size = Pt(size)
            r2.font.bold = False
            r2.font.color.rgb = C_MUTED if color == C_TEXT else C_LIGHT_MUTED
        else:
            r1 = p.add_run()
            r1.text = item
            r1.font.name = FONT
            r1.font.size = Pt(size)
            r1.font.color.rgb = color
    return tb


def add_step_card(slide, x, y, w, h, num, heading, body, accent=C_PRIMARY):
    add_rect(slide, x, y, w, h, C_WHITE, border_color=C_BORDER, rounded=True)
    # Number badge
    badge = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x + 0.14), Inches(y + 0.14), Inches(0.34), Inches(0.34))
    badge.fill.solid()
    badge.fill.fore_color.rgb = accent
    badge.line.fill.background()
    tf = badge.text_frame
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = str(num)
    r.font.name = FONT
    r.font.size = Pt(11)
    r.font.bold = True
    r.font.color.rgb = C_WHITE

    add_text(slide, x + 0.56, y + 0.14, w - 0.68, 0.34, heading, size=11.5, bold=True, color=C_DARK)
    add_text(slide, x + 0.56, y + 0.48, w - 0.68, h - 0.56, body, size=9.4, color=C_MUTED, line_spacing=1.20)


def add_img_fit(slide, img_path, img_size, box_x, box_y, box_w, box_h, center=True):
    iw, ih = img_size
    ar = iw / ih
    box_ar = box_w / box_h
    if ar > box_ar:
        w = box_w
        h = box_w / ar
    else:
        h = box_h
        w = box_h * ar
    x = box_x + (box_w - w) / 2 if center else box_x
    y = box_y + (box_h - h) / 2 if center else box_y
    return slide.shapes.add_picture(img_path, Inches(x), Inches(y), width=Inches(w), height=Inches(h))


def add_header(slide, kicker, title, subtitle=None, page_num=None, dark=False):
    add_bg(slide, C_DARK if dark else C_CREAM)
    add_rect(slide, 0, 0, 13.333, 0.06, C_PRIMARY)

    pill_bg = C_DARK_CARD if dark else C_TINT
    pill_fg = C_AMBER if dark else C_PRIMARY
    add_pill(slide, 0.65, 0.32, kicker, bg_color=pill_bg, text_color=pill_fg)

    add_text(slide, 0.65, 0.68, 12.0, 0.48, title, size=22.5, bold=True, color=C_WHITE if dark else C_DARK)
    if subtitle:
        add_text(slide, 0.65, 1.15, 12.0, 0.34, subtitle, size=10.8, color=C_LIGHT_MUTED if dark else C_MUTED)

    if page_num is not None:
        footer_col = C_LIGHT_MUTED if dark else C_MUTED
        add_text(slide, 0.65, 7.08, 6.0, 0.28, "GENCAR v2 · Muda-Mudi Cengkareng · gencar.my.id", size=8.5, color=footer_col)
        add_text(slide, 11.8, 7.08, 0.9, 0.28, f"{page_num:02d} / {TOTAL_SLIDES:02d}", size=8.5, bold=True, color=footer_col, align=PP_ALIGN.RIGHT)


def set_notes(slide, text):
    slide.notes_slide.notes_text_frame.text = text


def add_feature_card(slide, x, y, w, h, badge, heading, body, dark=False):
    bg = C_DARK_CARD if dark else C_WHITE
    bd = C_DARK_LINE if dark else C_BORDER
    add_rect(slide, x, y, w, h, bg, border_color=bd, border_pt=1.0, rounded=True)
    add_rect(slide, x + 0.14, y + 0.16, 0.06, 0.26, C_PRIMARY)
    add_text(slide, x + 0.28, y + 0.14, w - 0.42, 0.26, badge.upper(), size=8, bold=True, color=C_AMBER if dark else C_PRIMARY)
    add_text(slide, x + 0.16, y + 0.42, w - 0.32, 0.32, heading, size=12.2, bold=True, color=C_WHITE if dark else C_DARK)
    add_text(slide, x + 0.16, y + 0.76, w - 0.32, h - 0.86, body, size=9.6, color=C_LIGHT_MUTED if dark else C_MUTED, line_spacing=1.22)


def main():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    imgs = {}
    desktop_files = [
        "01_public_home.png", "02_public_kegiatan.png", "03_public_galeri.png",
        "04_login.png", "05_register.png", "06_member_beranda.png",
        "08_member_komunitas.png", "09_member_loker.png", "10_member_lapak.png",
        "11_member_profil.png", "12_member_statistik.png", "13_admin_anggota.png",
        "14_admin_kegiatan.png", "15_admin_pengumuman.png", "16_admin_komunitas.png",
        "17_admin_cms.png", "18_admin_statistik.png", "19_admin_pengaturan.png",
        "20_admin_wilayah.png", "21a_absen_kamera_desktop.png", "22_admin_tambah_manual.png",
        "23_admin_buat_kegiatan.png", "25_member_avatar_picker.png",
        "26_admin_desa.png", "27_admin_kelompok.png", "28_admin_link_registrasi.png",
    ]
    for fn in desktop_files:
        imgs[fn] = frame_desktop(fn, max_w=1500, dark_bg=False)
    imgs["dk_01_public_home.png"] = frame_desktop("01_public_home.png", max_w=1400, dark_bg=True)
    imgs["phone_07"] = frame_phone("07_member_mobile.png", max_h=1150)
    imgs["phone_21b"] = frame_phone("21b_absen_kamera_mobile.png", max_h=1150)
    imgs["avatar_showcase"] = build_avatar_showcase()
    imgs["trophy_showcase"] = build_trophy_showcase()

    # =========================================================================
    # SLIDE 1: COVER
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_bg(s, C_DARK)
    add_rect(s, 0, 0, 13.333, 0.08, C_PRIMARY)
    add_rect(s, 7.2, 0.08, 6.133, 7.42, C_DARK_CARD)

    if os.path.exists(LOGO_PATH):
        s.shapes.add_picture(LOGO_PATH, Inches(0.70), Inches(0.68), width=Inches(0.88))
    add_text(s, 1.72, 0.78, 4.5, 0.36, "GENCAR · CENGKARENG", size=12, bold=True, color=C_AMBER)
    add_text(s, 1.72, 1.12, 4.5, 0.30, "Generasi Muda-Mudi Cengkareng", size=10, color=C_LIGHT_MUTED)

    add_pill(s, 0.70, 1.95, "PRESENTASI FITUR & PANDUAN LENGKAP", bg_color=C_DARK_CARD, text_color=C_AMBER, width=3.35)
    add_text(s, 0.70, 2.40, 6.1, 1.55, "GENCAR v2\nPlatform Digital\nManajemen & Komunitas", size=34, bold=True, color=C_WHITE, line_spacing=1.10)
    add_text(s, 0.70, 4.45, 5.9, 1.15,
             "Ekosistem web terpadu untuk pendataan Generus & USMAN, absensi QR/GPS otomatis, 52 avatar & Hall of Achievements, hub komunitas, ekonomi warga, hingga CMS portal publik.",
             size=11.8, color=C_LIGHT_MUTED, line_spacing=1.35)

    add_rect(s, 0.70, 5.90, 5.8, 0.92, C_DARK_CARD, border_color=C_DARK_LINE, rounded=True)
    add_text(s, 0.92, 6.02, 2.5, 0.26, "LIVE PRODUCTION", size=8.5, bold=True, color=C_AMBER)
    add_text(s, 0.92, 6.30, 2.8, 0.34, "https://gencar.my.id", size=13, bold=True, color=C_WHITE)
    add_text(s, 3.85, 6.02, 2.4, 0.26, "INFRASTRUKTUR", size=8.5, bold=True, color=C_AMBER)
    add_text(s, 3.85, 6.30, 2.5, 0.34, "Cloudflare Edge · D1 · R2", size=11.5, bold=True, color=C_WHITE)

    p_home, sz_home = imgs["dk_01_public_home.png"]
    add_img_fit(s, p_home, sz_home, 7.45, 0.95, 5.55, 3.70)
    p_ph, sz_ph = imgs["phone_07"]
    add_img_fit(s, p_ph, sz_ph, 10.65, 3.45, 2.35, 3.65)
    set_notes(s, "Presentasi lengkap GENCAR v2 meliputi fitur publik, portal anggota, tata cara absensi, registrasi peserta, pembuatan kegiatan, Hall of Achievements, 52 avatar, serta tampilan Admin Daerah, Desa, dan Kelompok.")

    # =========================================================================
    # SLIDE 2: GAMBARAN UMUM & 4 PILAR
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "RINGKASAN EKOSISTEM", "Satu Platform Terpadu untuk Publik, Anggota & Pengurus",
               "GENCAR v2 menyatukan seluruh aktivitas organisasi dalam 4 pilar utama berbasis Cloudflare Edge.", page_num=2)

    pillars = [
        ("PILAR 01", "Portal Publik & CMS",
         "Wajah resmi organisasi di gencar.my.id: beranda, jadwal kegiatan, galeri foto, artikel, berita, profil pengurus, dan halaman tentang yang dikelola langsung lewat CMS."),
        ("PILAR 02", "Portal Anggota (Member)",
         "Akses mobile-first bagi Generus & USMAN: jadwal & absensi QR/GPS, kartu QR digital, 52 avatar karakter, Hall of Achievements (52 lencana), komunitas, loker & lapak warga."),
        ("PILAR 03", "Dashboard Admin 3-Level",
         "Kontrol akses berjenjang (Daerah, Desa, Kelompok) untuk manajemen anggota, kegiatan, RAB/rundown, pengumuman, serta kendali penuh Admin Daerah atas Komunitas & Approval Loker/Lapak."),
        ("PILAR 04", "Cloudflare Edge Native",
         "Dibangun dengan React + Vite + Hono + Drizzle ORM di atas Cloudflare Workers, D1 SQLite, R2 Storage, dan Cron Trigger sweep alpha otomatis setiap 15 menit."),
    ]
    for i, (b, h, body) in enumerate(pillars):
        add_feature_card(s, 0.65 + i * 3.07, 1.78, 2.88, 3.25, b, h, body)

    add_rect(s, 0.65, 5.38, 12.03, 1.38, C_DARK, rounded=True)
    stats = [
        ("3 Level RBAC", "Admin Daerah · Desa · Kelompok"),
        ("52 Avatar Karakter", "26 Genta + 26 Cahya + Upload R2"),
        ("52 Lencana Hall", "5 Kategori · 6 Tingkat Kelangkaan"),
        ("13 Menu Admin", "Terisolasi Ketat Sesuai Wilayah"),
    ]
    for i, (val, lbl) in enumerate(stats):
        sx = 0.90 + i * 2.95
        if i > 0:
            add_rect(s, sx - 0.18, 5.65, 0.02, 0.84, C_DARK_LINE)
        add_text(s, sx, 5.62, 2.7, 0.42, val, size=17, bold=True, color=C_AMBER)
        add_text(s, sx, 6.08, 2.7, 0.48, lbl, size=9.5, color=C_LIGHT_MUTED)
    set_notes(s, "Ringkasan 4 pilar GENCAR v2 beserta angka kunci: 3 level RBAC, 52 avatar karakter, 52 lencana Hall of Achievements, dan 13 menu admin.")

    # =========================================================================
    # SLIDE 3: PORTAL PUBLIK
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "PORTAL PUBLIK · GENCAR.MY.ID", "Website Resmi yang Informatif, Modern & Terintegrasi CMS",
               "Terbuka untuk masyarakat, orang tua, dan calon anggota tanpa perlu login.", page_num=3)

    p1, sz1 = imgs["01_public_home.png"]
    add_img_fit(s, p1, sz1, 0.55, 1.62, 7.65, 4.75)
    add_text(s, 0.65, 6.42, 7.45, 0.35, "Halaman Utama (/) — Hero branding, ringkasan program, agenda kegiatan & artikel terbaru", size=9.2, bold=True, color=C_MUTED, align=PP_ALIGN.CENTER)

    p2, sz2 = imgs["02_public_kegiatan.png"]
    add_img_fit(s, p2, sz2, 8.35, 1.62, 4.40, 2.38)
    add_text(s, 8.35, 3.98, 4.40, 0.25, "Agenda Kegiatan Publik (/kegiatan)", size=8.8, bold=True, color=C_MUTED, align=PP_ALIGN.CENTER)

    p3, sz3 = imgs["03_public_galeri.png"]
    add_img_fit(s, p3, sz3, 8.35, 4.28, 4.40, 2.38)
    add_text(s, 8.35, 6.64, 4.40, 0.25, "Galeri Dokumentasi (/galeri) · Artikel · Pengurus · Tentang", size=8.8, bold=True, color=C_MUTED, align=PP_ALIGN.CENTER)
    set_notes(s, "Portal publik gencar.my.id menampilkan beranda, agenda kegiatan publik, galeri dokumentasi, artikel, berita, struktur pengurus, dan tentang organisasi.")

    # =========================================================================
    # SLIDE 4: LOGIN & FORM REGISTRASI MANDIRI
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "AUTENTIKASI & PENDAFTARAN", "Login Multi-Metode & Form Registrasi Mandiri 3-Langkah",
               "Akses aman dengan Email/Password, Google OAuth, atau Magic Link aktivasi 15 menit.", page_num=4)

    add_rect(s, 0.65, 1.66, 5.85, 5.15, C_WHITE, border_color=C_BORDER, rounded=True)
    p4, sz4 = imgs["04_login.png"]
    add_img_fit(s, p4, sz4, 0.80, 1.80, 5.55, 3.25)
    add_text(s, 0.90, 5.12, 5.35, 0.30, "Halaman Login & Aktivasi (/login · /aktivasi)", size=12, bold=True, color=C_DARK)
    add_bullets(s, 0.90, 5.44, 5.35, 1.25, [
        ("Email/Password & Google OAuth", "Akses cepat dan aman bagi pengurus maupun anggota."),
        ("Magic Link 15 Menit", "Admin dapat mengirim tautan aktivasi sekali pakai untuk buka akses."),
        ("Proteksi Keamanan", "JWT HttpOnly, CSRF token, rate limiting, dan strict no-store cache."),
    ], size=9.4, spacing=4)

    add_rect(s, 6.83, 1.66, 5.85, 5.15, C_WHITE, border_color=C_BORDER, rounded=True)
    p5, sz5 = imgs["05_register.png"]
    add_img_fit(s, p5, sz5, 6.98, 1.80, 5.55, 3.25)
    add_text(s, 7.08, 5.12, 5.35, 0.30, "Form Registrasi Mandiri 3-Langkah (/daftar)", size=12, bold=True, color=C_DARK)
    add_bullets(s, 7.08, 5.44, 5.35, 1.25, [
        ("Langkah 1 — Data Diri & Wilayah", "Nama, gender, kategori (Generus/USMAN), Desa & Kelompok otomatis."),
        ("Langkah 2 — Pendidikan & Domisili", "Sekolah/kampus, kelas/jurusan, pekerjaan, alamat & data orang tua."),
        ("Langkah 3 — Foto & Akun", "Unggah foto profil ke R2, atur email/password, kirim ke antrean approval."),
    ], size=9.4, spacing=4)
    set_notes(s, "Halaman login mendukung email/password, Google OAuth, serta Magic Link 15 menit. Registrasi mandiri terdiri dari 3 langkah terstruktur.")

    # =========================================================================
    # SLIDE 5: CARA REGISTRASI PESERTA (MANDIRI VS MANUAL)  [NEW!]
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "ALUR PENDAFTARAN PESERTA", "Cara Registrasi Peserta: Link Mandiri vs. Penambahan Manual",
               "Dua jalur fleksibel agar pendataan Generus & USMAN cepat, akurat, dan terverifikasi per wilayah.", page_num=5)

    # Left: Jalur 1 — Link Registrasi Mandiri
    add_rect(s, 0.65, 1.64, 5.88, 5.20, C_WHITE, border_color=C_BORDER, rounded=True)
    add_pill(s, 0.85, 1.80, "JALUR 1 · REGISTRASI MANDIRI", bg_color=C_TINT, text_color=C_PRIMARY, width=2.65)
    p28, sz28 = imgs["28_admin_link_registrasi.png"]
    add_img_fit(s, p28, sz28, 0.82, 2.18, 5.54, 2.90)
    add_bullets(s, 0.88, 5.16, 5.42, 1.58, [
        ("1. Admin Buat Link Wilayah", "Klik 'Link Registrasi Mandiri', pilih Desa & Kelompok, lalu salin/bagikan ke WA."),
        ("2. Peserta Isi Form 3-Langkah", "Peserta membuka tautan (Desa & Kelompok otomatis terkunci) dan melengkapi biodata."),
        ("3. Verifikasi & Aktivasi", "Data masuk menu 'Pengajuan'; setelah disetujui admin, akun anggota langsung aktif."),
    ], size=9.3, spacing=4)

    # Right: Jalur 2 — Penambahan Secara Manual oleh Admin
    add_rect(s, 6.80, 1.64, 5.88, 5.20, C_WHITE, border_color=C_BORDER, rounded=True)
    add_pill(s, 7.00, 1.80, "JALUR 2 · TAMBAH MANUAL ADMIN", bg_color=RGBColor(0xE6, 0xF4, 0xF1), text_color=C_TEAL, width=2.85)
    p22, sz22 = imgs["22_admin_tambah_manual.png"]
    add_img_fit(s, p22, sz22, 6.97, 2.18, 5.54, 2.90)
    add_bullets(s, 7.03, 5.16, 5.42, 1.58, [
        ("1. Klik '+ Tambah Anggota'", "Di menu Anggota, admin membuka form penambahan peserta secara manual."),
        ("2. Lengkapi Biodata Inti", "Isi Nama, Kategori (Generus/USMAN), Gender, Telp, Desa/Kelompok, Pendidikan & Domisili."),
        ("3. Simpan & Buka Akses Login", "Data langsung tersimpan aktif; admin dapat kirim Magic Link agar peserta langsung login."),
    ], size=9.3, accent=C_TEAL, spacing=4)
    set_notes(s, "Slide ini memaparkan dua cara pendaftaran peserta: Jalur 1 via Link Registrasi Mandiri yang dibagikan ke WA, dan Jalur 2 via tombol + Tambah Anggota secara manual oleh admin.")

    # =========================================================================
    # SLIDE 6: SECTION DIVIDER — PORTAL ANGGOTA (Dark)
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_bg(s, C_DARK)
    add_rect(s, 0, 0, 13.333, 0.08, C_PRIMARY)

    add_pill(s, 0.75, 1.05, "BAGIAN 01", bg_color=C_DARK_CARD, text_color=C_AMBER, width=1.45)
    add_text(s, 0.75, 1.50, 7.5, 1.20, "Portal Anggota\n(Member Experience)", size=38, bold=True, color=C_WHITE, line_spacing=1.08)
    add_text(s, 0.75, 2.95, 7.2, 0.82,
             "Dirancang mobile-first agar Generus dan USMAN nyaman melakukan absensi QR/GPS, mengoleksi 52 avatar & lencana, terhubung di komunitas, hingga mencari loker & lapak warga.",
             size=12.2, color=C_LIGHT_MUTED, line_spacing=1.35)

    mods = [
        ("01", "Beranda & Absensi QR/GPS", "Jadwal kegiatan, tata cara absen 4 langkah, izin & polling"),
        ("02", "Hub Komunitas", "Grup WA resmi, Papan Ajak Bareng & Teman Se-Minat"),
        ("03", "Loker & Lapak Warga", "Lowongan kerja & UMKM warga (kurasi Admin Daerah)"),
        ("04", "Profil, Kartu QR & 52 Avatar", "Biodata, Kartu Digital QR, 52 avatar Genta/Cahya + R2"),
        ("05", "Statistik & Hall of Achievements", "Streak Api, ketepatan waktu & 52 lencana pencapaian"),
    ]
    for i, (num, m_title, m_desc) in enumerate(mods):
        my = 4.02 + i * 0.56
        add_text(s, 0.75, my, 0.45, 0.36, num, size=12, bold=True, color=C_AMBER)
        add_text(s, 1.25, my, 2.75, 0.36, m_title, size=11.2, bold=True, color=C_WHITE)
        add_text(s, 4.08, my, 4.7, 0.36, m_desc, size=10.2, color=C_LIGHT_MUTED)

    p_ph, sz_ph = imgs["phone_07"]
    add_img_fit(s, p_ph, sz_ph, 9.25, 0.85, 3.35, 5.85)
    add_text(s, 11.8, 7.08, 0.9, 0.28, f"06 / {TOTAL_SLIDES:02d}", size=8.5, bold=True, color=C_LIGHT_MUTED, align=PP_ALIGN.RIGHT)
    set_notes(s, "Masuk ke Bagian 1: Portal Anggota dengan 5 modul utama yang responsif di HP dan desktop.")

    # =========================================================================
    # SLIDE 7: BERANDA ANGGOTA & MOBILE RESPONSIVE
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "MEMBER · BERANDA", "Beranda Anggota, Pengumuman Interaktif & Tampilan Mobile",
               "Pusat aktivitas harian anggota yang tampil rapi di desktop maupun layar ponsel.", page_num=7)

    p6, sz6 = imgs["06_member_beranda.png"]
    add_img_fit(s, p6, sz6, 0.55, 1.62, 7.25, 4.65)
    p_ph, sz_ph = imgs["phone_07"]
    add_img_fit(s, p_ph, sz_ph, 7.75, 1.62, 2.15, 4.65)

    add_rect(s, 10.00, 1.68, 2.75, 4.55, C_WHITE, border_color=C_BORDER, rounded=True)
    add_text(s, 10.18, 1.84, 2.40, 0.34, "Fitur Utama Beranda", size=12, bold=True, color=C_DARK)
    add_bullets(s, 10.18, 2.24, 2.40, 3.85, [
        ("Ringkasan Jadwal", "Daftar kegiatan mendatang sesuai wilayah Daerah, Desa & Kelompok."),
        ("Pengumuman Resmi", "Info terpin dari pengurus tampil paling atas di beranda."),
        ("Polling Interaktif", "Anggota langsung ikut voting jadwal atau keputusan kegiatan."),
        ("Panduan Onboarding", "Tombol Panduan interaktif memandu anggota baru fitur demi fitur."),
    ], size=9.6, spacing=9)

    add_text(s, 0.65, 6.40, 9.20, 0.32, "Desain Mobile-First — navigasi cepat, tombol Panduan & Keluar proporsional di semua ukuran layar.", size=9.2, bold=True, color=C_MUTED)
    set_notes(s, "Beranda anggota menampilkan jadwal terdekat, pengumuman resmi, polling interaktif, dan tombol panduan yang responsif di desktop maupun HP.")

    # =========================================================================
    # SLIDE 8: HALAMAN ABSENSI — KAMERA SCANNER QR & VALIDASI GPS  [UPGRADED!]
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "MEMBER · HALAMAN ABSENSI LIVE", "Halaman Absensi: Kamera Scanner QR & Validasi GPS Real-Time",
               "Kamera QR scanner langsung aktif di Beranda lengkap dengan status GPS dalam radius & peta lokasi.", page_num=8)

    p21a, sz21a = imgs["21a_absen_kamera_desktop.png"]
    add_img_fit(s, p21a, sz21a, 0.55, 1.62, 6.85, 4.65)

    p21b, sz21b = imgs["phone_21b"]
    add_img_fit(s, p21b, sz21b, 7.45, 1.62, 2.25, 4.65)

    add_rect(s, 9.82, 1.68, 2.90, 4.55, C_WHITE, border_color=C_BORDER, rounded=True)
    add_text(s, 10.00, 1.84, 2.54, 0.34, "Komponen Halaman Absen", size=11.8, bold=True, color=C_DARK)
    add_bullets(s, 10.00, 2.24, 2.54, 3.88, [
        ("Kamera Scanner QR", "Viewfinder kamera otomatis aktif untuk memindai QR Wilayah di lokasi acara."),
        ("Indikator GPS & Radius", "Menghitung jarak (Haversine) & menampilkan status hijau saat di dalam radius."),
        ("Peta Lokasi Interaktif", "Memperlihatkan titik lokasi kegiatan serta posisi anggota secara real-time."),
        ("Tombol Ajukan Izin", "Akses cepat mengirim izin berhalangan hadir langsung dari kartu kegiatan."),
    ], size=9.2, spacing=8)

    add_text(s, 0.65, 6.40, 9.05, 0.32, "Tampilan Kamera Scanner QR Aktif (Desktop & Mobile) — siap pindai QR Wilayah tanpa perlu install aplikasi tambahan.", size=9.2, bold=True, color=C_MUTED)
    set_notes(s, "Slide ini memperlihatkan tampilan asli halaman absensi saat kamera scanner QR terbuka, lengkap dengan viewfinder pemindaian, status GPS dalam radius, peta lokasi, dan tombol Ajukan Izin.")

    # =========================================================================
    # SLIDE 9: TATA CARA ABSENSI LENGKAP (4 LANGKAH & MODE GANDA)  [NEW!]
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "MEMBER · TATA CARA ABSENSI", "Tata Cara Absensi Lengkap: 4 Langkah Cepat, Izin & Auto Alpha",
               "Panduan operasional absensi di lokasi kegiatan agar proses cepat, tertib, dan anti-titip absen.", page_num=9)

    steps = [
        (1, "Login & Buka Beranda", "Masuk ke gencar.my.id/member. Kegiatan aktif hari ini (Daerah, Desa, atau Kelompok) otomatis tampil di bagian atas Beranda.", C_PRIMARY),
        (2, "Izinkan GPS & Kamera", "Klik 'Izinkan' saat browser meminta akses Lokasi & Kamera. Tunggu beberapa detik hingga indikator GPS berwarna hijau (Dalam radius).", C_AMBER),
        (3, "Arahkan ke QR Wilayah", "Arahkan kotak kamera scanner ke poster/layar QR Wilayah resmi dari panitia. Sistem otomatis membaca token QR & memverifikasi lokasi.", C_TEAL),
        (4, "Hadir Tercatat Otomatis", "Notifikasi berhasil muncul; status Hadir & jam kedatangan langsung masuk ke Statistik, menambah Streak Api & progres Hall of Achievements.", C_PRIMARY),
    ]
    for i, (num, stitle, sbody, scol) in enumerate(steps):
        sx = 0.65 + i * 3.07
        add_rect(s, sx, 1.70, 2.88, 2.85, C_WHITE, border_color=C_BORDER, rounded=True)
        add_rect(s, sx, 1.70, 2.88, 0.08, scol)
        add_pill(s, sx + 0.16, 1.92, f"LANGKAH {num}", bg_color=C_TINT, text_color=scol, width=1.30)
        add_text(s, sx + 0.16, 2.34, 2.56, 0.40, stitle, size=12.5, bold=True, color=C_DARK)
        add_text(s, sx + 0.16, 2.78, 2.56, 1.62, sbody, size=9.6, color=C_MUTED, line_spacing=1.28)

    add_rect(s, 0.65, 4.82, 5.88, 1.98, C_DARK, rounded=True)
    add_pill(s, 0.88, 5.00, "MODE ALTERNATIF · SCAN PANITIA", bg_color=C_DARK_CARD, text_color=C_AMBER, width=2.85)
    add_text(s, 0.88, 5.38, 5.42, 0.34, "Kendala Kamera/GPS? Gunakan Kartu Anggota Digital QR", size=12.5, bold=True, color=C_WHITE)
    add_text(s, 0.88, 5.76, 5.42, 0.88,
             "Jika HP peserta terkendala kamera atau sinyal GPS, cukup buka menu Profil → tampilkan Kartu Anggota Digital QR, lalu panitia memindai kartu tersebut dari Scanner Admin di lokasi.",
             size=9.8, color=C_LIGHT_MUTED, line_spacing=1.30)

    add_rect(s, 6.80, 4.82, 5.88, 1.98, C_WHITE, border_color=C_BORDER, rounded=True)
    add_pill(s, 7.03, 5.00, "IZIN ONLINE & AUTO ALPHA", bg_color=RGBColor(0xE6, 0xF4, 0xF1), text_color=C_TEAL, width=2.45)
    add_text(s, 7.03, 5.38, 5.42, 0.34, "Berhalangan Hadir? Kirim Izin Sebelum Acara Selesai", size=12.5, bold=True, color=C_DARK)
    add_text(s, 7.03, 5.76, 5.42, 0.88,
             "Klik tombol 'Ajukan Izin' pada kartu kegiatan dan tuliskan alasan (sakit, kuliah, kerja, dll.). Peserta yang tidak hadir dan tidak mengajukan izin otomatis tercatat Alpha oleh Cloudflare Cron setiap 15 menit.",
             size=9.8, color=C_MUTED, line_spacing=1.30)
    set_notes(s, "Slide ini merinci tata cara absensi 4 langkah, solusi alternatif menggunakan Kartu Anggota Digital QR bila HP terkendala kamera/GPS, serta alur Izin Online dan Auto Alpha Cron 15 menit.")

    # =========================================================================
    # SLIDE 9: HUB KOMUNITAS
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "MEMBER · HUB KOMUNITAS", "Hub Komunitas: Grup WA, Papan Ajak Bareng & Teman Se-Minat",
               "Mempererat silaturahmi muda-mudi lintas desa & kelompok berdasarkan minat dan hobi.", page_num=10)

    add_feature_card(s, 0.65, 1.68, 4.35, 1.56, "DIREKTORI GRUP WA", "Lingkar Minat & Perantauan",
                     "Akses terkurasi ke grup WhatsApp olahraga, IT & kreatif, warga perantauan, hingga kajian & tahfidz. Pembuatan grup resmi dikelola khusus oleh Admin Daerah.")
    add_feature_card(s, 0.65, 3.38, 4.35, 1.56, "PAPAN AJAK BARENG", "Koordinasi Acara & Nebeng",
                     "Anggota bisa memposting ajakan futsal, olahraga, belajar bareng, atau nebeng ke sambung lengkap dengan kuota peserta & kontak WA.")
    add_feature_card(s, 0.65, 5.08, 4.35, 1.56, "COCOK HOBIMU", "Teman Se-Minat Otomatis",
                     "Rekomendasi grup dan sesama anggota yang memiliki hobi sama secara otomatis berdasarkan tag hobi pada profil masing-masing.")

    p8, sz8 = imgs["08_member_komunitas.png"]
    add_img_fit(s, p8, sz8, 5.15, 1.62, 7.65, 5.10)
    set_notes(s, "Hub Komunitas menampilkan Direktori Grup WA yang dikelola resmi oleh Admin Daerah, Papan Ajak Bareng, dan rekomendasi Teman Se-Minat.")

    # =========================================================================
    # SLIDE 10: LOWONGAN KERJA & LAPAK WARGA (WITH APPROVAL RULE)
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "MEMBER · EKONOMI & KARIER", "Portal Lowongan Kerja & Lapak Warga (Kurasi Admin Daerah)",
               "Menghubungkan peluang karier & UMKM warga secara aman — hanya tayang setelah disetujui Admin Daerah.", page_num=11)

    add_rect(s, 0.65, 1.66, 5.88, 4.55, C_WHITE, border_color=C_BORDER, rounded=True)
    p9, sz9 = imgs["09_member_loker.png"]
    add_img_fit(s, p9, sz9, 0.80, 1.78, 5.58, 3.05)
    add_text(s, 0.90, 4.88, 5.38, 0.30, "Portal Lowongan Kerja (Loker)", size=12, bold=True, color=C_DARK)
    add_bullets(s, 0.90, 5.18, 5.38, 0.95, [
        ("Beragam Tipe Kerja", "Full-time, part-time, magang, hingga freelance/remote."),
        ("Masa Berlaku Otomatis", "Dilengkapi tanggal kadaluarsa & kontak langsung pemberi kerja."),
    ], size=9.4, spacing=4)

    add_rect(s, 6.80, 1.66, 5.88, 4.55, C_WHITE, border_color=C_BORDER, rounded=True)
    p10, sz10 = imgs["10_member_lapak.png"]
    add_img_fit(s, p10, sz10, 6.95, 1.78, 5.58, 3.05)
    add_text(s, 7.05, 4.88, 5.38, 0.30, "Lapak Usaha & Jasa Warga", size=12, bold=True, color=C_DARK)
    add_bullets(s, 7.05, 5.18, 5.38, 0.95, [
        ("Direktori UMKM Internal", "Kuliner, jasa IT, les privat, desain/foto, hingga produk rumahan."),
        ("Langsung ke WhatsApp", "Foto produk, kisaran harga mulai, lokasi, dan tombol pesan cepat."),
    ], size=9.4, spacing=4)

    # Bottom governance banner
    add_rect(s, 0.65, 6.32, 12.03, 0.56, C_DARK, rounded=True)
    add_text(s, 0.88, 6.42, 11.6, 0.36,
             "ALUR KURASI: Setiap kiriman Loker & Lapak Warga berstatus menunggu review dan hanya tampil ke anggota setelah di-approve oleh Admin Daerah.",
             size=10.0, bold=True, color=C_AMBER, align=PP_ALIGN.CENTER)
    set_notes(s, "Loker dan Lapak Warga menerapkan alur kurasi ketat: kiriman hanya akan tampil di halaman anggota setelah mendapat persetujuan (approval) dari Admin Daerah.")

    # =========================================================================
    # SLIDE 11: PROFIL ANGGOTA & KARTU DIGITAL QR
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "MEMBER · IDENTITAS DIGITAL", "Profil Biodata Lengkap & Kartu Anggota Digital QR",
               "Satu identitas digital terverifikasi untuk setiap anggota Generus maupun USMAN.", page_num=12)

    p11, sz11 = imgs["11_member_profil.png"]
    add_img_fit(s, p11, sz11, 0.55, 1.62, 7.65, 5.10)

    add_rect(s, 8.38, 1.68, 4.30, 5.00, C_WHITE, border_color=C_BORDER, rounded=True)
    add_text(s, 8.62, 1.88, 3.82, 0.36, "Identitas & Kemandirian Data", size=13, bold=True, color=C_DARK)
    add_bullets(s, 8.62, 2.34, 3.82, 4.15, [
        ("Kartu Anggota Digital QR", "Menampilkan nomor unik anggota & kode QR siap pindai untuk absensi cepat di lokasi kegiatan."),
        ("Biodata Terstruktur", "Mencakup status Generus/USMAN, pendidikan, sekolah/kampus, pekerjaan, domisili, dan kontak orang tua."),
        ("Foto Profil & 52 Avatar", "Pilih dari 52 avatar karakter Genta/Cahya atau unggah foto pribadi ke Cloudflare R2."),
        ("Tag Hobi & Minat", "Menjadi dasar pencocokan otomatis pada fitur Hub Komunitas & membuka lencana hobi."),
        ("Pengajuan Ubah Profil", "Perubahan data krusial melewati persetujuan admin agar integritas database terjaga."),
    ], size=9.9, spacing=9)
    set_notes(s, "Halaman Profil memuat biodata lengkap, Kartu Anggota Digital QR, pilihan avatar/foto profil, tag hobi, dan pengajuan ubah profil.")

    # =========================================================================
    # SLIDE 12: KOLEKSI FOTO PROFIL & 52 AVATAR KARAKTER  [NEW!]
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "MEMBER · FOTO PROFIL & AVATAR", "Pilihan Foto Profil: 52 Avatar Karakter (Genta & Cahya) + Upload R2",
               "Terkunci sesuai gender (26 Genta Cowok · 26 Cahya Cewek), terbuka lewat trophy & hobi, atau upload foto sendiri.", page_num=13)

    # Left: Real AvatarPicker modal screenshot + summary bullets
    add_rect(s, 0.65, 1.64, 5.45, 5.20, C_WHITE, border_color=C_BORDER, rounded=True)
    p25, sz25 = imgs["25_member_avatar_picker.png"]
    add_img_fit(s, p25, sz25, 0.80, 1.78, 5.15, 3.25)
    add_text(s, 0.88, 5.10, 5.00, 0.28, "Cara Ganti Foto Profil / Avatar", size=11.5, bold=True, color=C_DARK)
    add_bullets(s, 0.88, 5.40, 5.00, 1.35, [
        ("Gratis (Default)", "Genta Base (peci koko) & Cahya Base (hijab gamis)."),
        ("Unlock dari Hobi (16)", "Atlet, Musisi, Kutu Buku, Chef, Magician, Gamer, Teknisi, Traveler."),
        ("Unlock Streak & Trophy (34)", "Beruang, Alien, Pirate, Ninja, Astronot, Robot, Firaun/Cleopatra, Raja/Ratu, Haji, Pramuka, Dokter, Pahlawan, Gatotkaca/Srikandi, Pilot."),
        ("Upload Foto Sendiri", "Dukungan upload foto profil pribadi langsung ke Cloudflare R2."),
    ], size=8.8, spacing=3)

    # Right: Real 4x4 Avatar Showcase Collage from frontend/public/avatars
    add_rect(s, 6.26, 1.64, 6.42, 5.20, C_WHITE, border_color=C_BORDER, rounded=True)
    p_av, sz_av = imgs["avatar_showcase"]
    add_img_fit(s, p_av, sz_av, 6.38, 1.72, 6.18, 5.04)
    set_notes(s, "GENCAR v2 memiliki 52 avatar karakter orisinal (26 Genta untuk cowok dan 26 Cahya untuk cewek) yang terbuka lewat pencapaian trophy dan hobi, ditambah opsi upload foto profil sendiri ke R2.")

    # =========================================================================
    # SLIDE 13: STATISTIK KEHADIRAN & STREAK API
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "MEMBER · STATISTIK & STREAK", "Statistik Kehadiran Real-Time, Streak Api & Ketepatan Waktu",
               "Mendorong konsistensi kehadiran muda-mudi lewat visualisasi progres yang informatif.", page_num=14)

    add_rect(s, 0.65, 1.68, 4.30, 5.00, C_WHITE, border_color=C_BORDER, rounded=True)
    add_text(s, 0.88, 1.88, 3.84, 0.36, "Pantau Progres Kehadiran", size=13, bold=True, color=C_DARK)
    add_bullets(s, 0.88, 2.34, 3.84, 4.15, [
        ("Rekap Kehadiran Personal", "Ringkasan persentase Hadir, Izin, dan Alpha lengkap dengan riwayat tiap kegiatan."),
        ("Streak & Tier Api", "Penghitung kehadiran beruntun dengan tingkatan tier (Pemula → Menyala → Konsisten) & ikon api SVG native."),
        ("Analisis Ketepatan Waktu", "Mencatat rata-rata keterlambatan maupun rekor kehadiran tepat waktu anggota."),
        ("Terhubung ke Hall of Achievements", "Setiap kehadiran, streak, dan ketepatan waktu otomatis membuka lencana & avatar baru."),
    ], size=10.0, spacing=10)

    p12, sz12 = imgs["12_member_statistik.png"]
    add_img_fit(s, p12, sz12, 5.12, 1.62, 7.65, 5.10)
    set_notes(s, "Halaman Statistik menampilkan rekap kehadiran, Streak Api bertingkat, dan analisis ketepatan waktu yang langsung terhubung ke Hall of Achievements.")

    # =========================================================================
    # SLIDE 14: HALL OF ACHIEVEMENTS (52 LENCANA PENCAPAIAN)  [NEW!]
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "MEMBER · HALL OF ACHIEVEMENTS", "Hall of Achievements: 52 Lencana Pencapaian di 5 Kategori",
               "Sistem gamifikasi lengkap dengan 6 tingkat kelangkaan (Common → Mythic) dan progres bar real-time.", page_num=15)

    # Left: Real 5x3 Trophy Showcase Collage from frontend/public/achievements
    add_rect(s, 0.65, 1.64, 7.75, 5.20, C_WHITE, border_color=C_BORDER, rounded=True)
    p_tr, sz_tr = imgs["trophy_showcase"]
    add_img_fit(s, p_tr, sz_tr, 0.76, 1.74, 7.53, 5.00)

    # Right: Breakdown of all 5 categories & 6 rarities
    add_rect(s, 8.58, 1.64, 4.10, 5.20, C_WHITE, border_color=C_BORDER, rounded=True)
    add_text(s, 8.80, 1.82, 3.66, 0.32, "5 Kategori Pencapaian (52 Trophy)", size=12, bold=True, color=C_DARK)
    add_bullets(s, 8.80, 2.20, 3.66, 3.25, [
        ("Kehadiran (8)", "Langkah Pertama (1×), 5×, 10×, 25×, 50×, 100×, 150×, hingga 200× hadir."),
        ("Streak (8)", "Menyala 5×, 10×, 20×, 40×, 75×, Dewa Streak 100×, Bangkit dari Abu & Salvage."),
        ("Ketepatan (9)", "Zero Telat (25×/50×/100×), Pagi Early, Overcome Late & Legenda Waktu."),
        ("Kegiatan (13)", "Tingkat Kelompok/Desa/Daerah, Double Duty, Siang-Malam, Weekend, Penjelajah & Izin Pertama."),
        ("Profil & Hobi (14)", "8 lencana Hobi (Olahraga, IT, Musik, Seni, Kuliner, Literasi, Gaming, Traveling), QR Download & Avatar Legend."),
    ], size=9.1, spacing=6)

    # Rarity strip
    add_rect(s, 8.78, 5.58, 3.70, 1.08, C_TINT, border_color=C_BORDER, rounded=True)
    add_text(s, 8.92, 5.66, 3.42, 0.24, "6 TINGKAT KELANGKAAN (RARITY)", size=8.3, bold=True, color=C_PRIMARY)
    add_text(s, 8.92, 5.94, 3.42, 0.64, "Common · Uncommon · Rare · Epic · Legendary · Mythic\nKlik tiap lencana untuk melihat detail & progres.", size=8.8, color=C_MUTED, line_spacing=1.28)
    set_notes(s, "Hall of Achievements memiliki 52 lencana ilustrasi khusus yang terbagi dalam 5 kategori (Kehadiran, Streak, Ketepatan, Kegiatan, Profil & Hobi) dan 6 tingkat kelangkaan dari Common hingga Mythic.")

    # =========================================================================
    # SLIDE 15: SECTION DIVIDER — DASHBOARD ADMIN & RBAC 3-LEVEL (Dark)
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_bg(s, C_DARK)
    add_rect(s, 0, 0, 13.333, 0.08, C_PRIMARY)

    add_pill(s, 0.75, 0.78, "BAGIAN 02", bg_color=C_DARK_CARD, text_color=C_AMBER, width=1.45)
    add_text(s, 0.75, 1.22, 11.8, 0.68, "Dashboard Admin Berjenjang (3-Level RBAC)", size=33, bold=True, color=C_WHITE)
    add_text(s, 0.75, 1.96, 11.4, 0.52,
             "Setiap pengurus hanya melihat & mengelola wilayah tugasnya. Pembuatan Komunitas serta Approval tayang Loker & Lapak khusus wewenang Admin Daerah.",
             size=11.8, color=C_LIGHT_MUTED)

    roles = [
        ("LEVEL 1 · SUPER ADMIN", "Admin Daerah",
         "• Akses penuh seluruh Desa & Kelompok\n• Buat & kelola Grup Komunitas resmi\n• Approval tayang Loker & Lapak Warga\n• Kelola Wilayah, User Admin & Feature Flags\n• Kelola CMS Web Publik & Statistik Daerah"),
        ("LEVEL 2 · KOORDINATOR DESA", "Admin Desa",
         "• Kelola seluruh anggota & kelompok di desanya\n• Buat & pantau kegiatan tingkat Desa\n• Approval pendaftaran & ubah profil desa\n• Tidak dapat membuat grup Komunitas\n• Loker/Lapak tetap butuh approve Admin Daerah"),
        ("LEVEL 3 · PENGURUS KELOMPOK", "Admin Kelompok",
         "• Akses terisolasi khusus anggota kelompoknya\n• Tambah anggota manual & Link Registrasi\n• Buat kegiatan, scan QR & kelola izin kelompok\n• Tidak dapat membuat grup Komunitas\n• Loker/Lapak tetap butuh approve Admin Daerah"),
    ]
    for i, (lvl, r_name, r_body) in enumerate(roles):
        rx = 0.75 + i * 4.02
        add_rect(s, rx, 2.78, 3.78, 3.85, C_DARK_CARD, border_color=C_DARK_LINE, rounded=True)
        add_rect(s, rx, 2.78, 3.78, 0.08, C_PRIMARY if i == 0 else (C_AMBER if i == 1 else C_TEAL))
        add_text(s, rx + 0.24, 3.04, 3.30, 0.28, lvl, size=8.5, bold=True, color=C_AMBER)
        add_text(s, rx + 0.24, 3.34, 3.30, 0.42, r_name, size=18, bold=True, color=C_WHITE)
        add_text(s, rx + 0.24, 3.88, 3.30, 2.55, r_body, size=10.2, color=C_LIGHT_MUTED, line_spacing=1.42)

    add_text(s, 11.8, 7.08, 0.9, 0.28, f"16 / {TOTAL_SLIDES:02d}", size=8.5, bold=True, color=C_LIGHT_MUTED, align=PP_ALIGN.RIGHT)
    set_notes(s, "Slide RBAC 3-level menegaskan pembagian wewenang: Admin Desa dan Admin Kelompok tidak bisa membuat komunitas, dan Loker maupun Lapak hanya tayang setelah disetujui Admin Daerah.")

    # =========================================================================
    # SLIDE 16: TAMPILAN ADMIN DESA & ADMIN KELOMPOK  [NEW!]
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "ADMIN · ISOLASI WILAYAH", "Tampilan Dashboard Admin Desa & Admin Kelompok",
               "Data anggota, KPI, dan filter otomatis terkunci sesuai cakupan wilayah masing-masing akun.", page_num=17)

    # Left: Admin Desa
    add_rect(s, 0.65, 1.64, 5.88, 4.58, C_WHITE, border_color=C_BORDER, rounded=True)
    add_pill(s, 0.85, 1.78, "TAMPILAN ADMIN DESA", bg_color=RGBColor(0xFE, 0xF3, 0xC7), text_color=C_AMBER, width=2.20)
    p26, sz26 = imgs["26_admin_desa.png"]
    add_img_fit(s, p26, sz26, 0.80, 2.16, 5.58, 3.02)
    add_bullets(s, 0.88, 5.24, 5.42, 0.92, [
        ("Scope Satu Desa", "Menampilkan seluruh kelompok dalam desa (mis. Desa Cengkareng Barat)."),
        ("Batasan Akses", "Tanpa menu Wilayah/Feature Flags & tidak dapat membuat grup Komunitas."),
    ], size=9.2, accent=C_AMBER, spacing=3)

    # Right: Admin Kelompok
    add_rect(s, 6.80, 1.64, 5.88, 4.58, C_WHITE, border_color=C_BORDER, rounded=True)
    add_pill(s, 7.00, 1.78, "TAMPILAN ADMIN KELOMPOK", bg_color=RGBColor(0xE6, 0xF4, 0xF1), text_color=C_TEAL, width=2.55)
    p27, sz27 = imgs["27_admin_kelompok.png"]
    add_img_fit(s, p27, sz27, 6.95, 2.16, 5.58, 3.02)
    add_bullets(s, 7.03, 5.24, 5.42, 0.92, [
        ("Scope Satu Kelompok", "Hanya memuat anggota kelompoknya sendiri (mis. Cengkareng Barat 1)."),
        ("Anti-Bocor & Batasan", "Strict no-store cache + tidak dapat membuat Komunitas maupun approve Loker/Lapak."),
    ], size=9.2, accent=C_TEAL, spacing=3)

    # Bottom rule summary strip
    add_rect(s, 0.65, 6.32, 12.03, 0.56, C_DARK, rounded=True)
    add_text(s, 0.88, 6.42, 11.6, 0.36,
             "KEBIJAKAN HAK AKSES: Admin Desa & Kelompok fokus operasional wilayah · Pembuatan Komunitas & Approval Loker/Lapak terpusat di Admin Daerah.",
             size=9.8, bold=True, color=C_AMBER, align=PP_ALIGN.CENTER)
    set_notes(s, "Perbandingan langsung tampilan Admin Desa (scope 1 desa) dan Admin Kelompok (scope 1 kelompok), lengkap dengan batasan hak akses Komunitas dan Loker/Lapak.")

    # =========================================================================
    # SLIDE 17: ADMIN — KELOLA ANGGOTA, KENAIKAN KELAS & APPROVAL
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "ADMIN · MANAJEMEN ANGGOTA", "Kelola Data Anggota, Kenaikan Kelas & Persetujuan Berjenjang",
               "Database terpusat Generus & USMAN dengan pembaruan massal tahunan yang praktis.", page_num=18)

    p13, sz13 = imgs["13_admin_anggota.png"]
    add_img_fit(s, p13, sz13, 0.55, 1.62, 7.70, 5.10)

    add_rect(s, 8.42, 1.68, 4.26, 5.00, C_WHITE, border_color=C_BORDER, rounded=True)
    add_text(s, 8.65, 1.88, 3.80, 0.36, "Kendali Data Anggota", size=13, bold=True, color=C_DARK)
    add_bullets(s, 8.65, 2.34, 3.80, 4.18, [
        ("Kartu KPI Real-Time", "Total anggota sesuai scope wilayah, status Aktif, Pending, dan Perantauan."),
        ("Filter & Pencarian Cepat", "Cari berdasarkan nama, telepon, desa, kelompok, kategori, atau pendidikan."),
        ("Link Registrasi & Tambah Manual", "Mendukung pendaftaran mandiri via link maupun input manual oleh admin."),
        ("Wizard Kenaikan Kelas", "Naikkan kelas massal (SMP/SMA) & kelulusan Generus ke USMAN sekaligus."),
        ("Panel Pengajuan", "Verifikasi pendaftaran baru & permintaan perubahan profil dari anggota."),
    ], size=9.9, spacing=9)
    set_notes(s, "Menu Anggota menampilkan KPI real-time, pencarian, link registrasi, input manual, wizard kenaikan kelas, dan panel approval pengajuan.")

    # =========================================================================
    # SLIDE 18: ADMIN — CARA PEMBUATAN KEGIATAN & ABSENSI  [NEW!]
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "ADMIN · CARA PEMBUATAN KEGIATAN", "Cara Membuat Kegiatan Baru, Atur GPS/Radius, RAB & Rundown",
               "Dari pembuatan jadwal acara hingga undangan WhatsApp dan sweep alpha otomatis.", page_num=19)

    # Left: Modal Buat Kegiatan Baru
    add_rect(s, 0.65, 1.64, 5.88, 5.20, C_WHITE, border_color=C_BORDER, rounded=True)
    add_pill(s, 0.85, 1.78, "FORM BUAT KEGIATAN BARU", bg_color=C_TINT, text_color=C_PRIMARY, width=2.45)
    p23, sz23 = imgs["23_admin_buat_kegiatan.png"]
    add_img_fit(s, p23, sz23, 0.80, 2.16, 5.58, 3.12)
    add_bullets(s, 0.88, 5.34, 5.42, 1.40, [
        ("1. Judul, Kategori & Tingkat", "Pilih Sambung Rutin, Pemantapan, Keakraban, dll. + tingkat Daerah/Desa/Kelompok."),
        ("2. Jadwal & Lokasi GPS", "Atur tanggal, jam mulai–selesai, lokasi, serta aktifkan Wajib GPS + radius (meter)."),
        ("3. Simpan & Siap Absen", "Kegiatan langsung muncul di Beranda Member sesuai target wilayah."),
    ], size=9.2, spacing=4)

    # Right: Daftar Kegiatan & Kelengkapan Operasional
    add_rect(s, 6.80, 1.64, 5.88, 5.20, C_WHITE, border_color=C_BORDER, rounded=True)
    add_pill(s, 7.00, 1.78, "KELOLA ACARA, RAB & ABSENSI", bg_color=RGBColor(0xE6, 0xF4, 0xF1), text_color=C_TEAL, width=2.65)
    p14, sz14 = imgs["14_admin_kegiatan.png"]
    add_img_fit(s, p14, sz14, 6.95, 2.16, 5.58, 3.12)
    add_bullets(s, 7.03, 5.34, 5.42, 1.40, [
        ("RAB & Rundown Terintegrasi", "Susun anggaran biaya & susunan acara langsung di detail kegiatan."),
        ("Undangan WA & Scanner QR", "Salin template undangan WA siap kirim, scan QR peserta & kelola izin."),
        ("Auto Alpha Sweep (Cron)", "Cloudflare Cron tiap 15 menit otomatis menandai peserta tanpa keterangan."),
    ], size=9.2, accent=C_TEAL, spacing=4)
    set_notes(s, "Slide ini memperlihatkan form Buat Kegiatan Baru lengkap dengan opsi GPS dan radius, serta pengelolaan daftar kegiatan, RAB, rundown, undangan WA, dan auto alpha sweep.")

    # =========================================================================
    # SLIDE 19: ADMIN — PENGUMUMAN, POLLING & MODERASI KOMUNITAS
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "ADMIN · KOMUNIKASI & KURASI", "Pengumuman, Polling, Kelola Komunitas & Approval Loker/Lapak",
               "Kontrol komunikasi resmi sekaligus kurasi konten komunitas dan ekonomi warga di Admin Daerah.", page_num=20)

    add_rect(s, 0.65, 1.66, 5.88, 5.15, C_WHITE, border_color=C_BORDER, rounded=True)
    p15, sz15 = imgs["15_admin_pengumuman.png"]
    add_img_fit(s, p15, sz15, 0.80, 1.80, 5.58, 3.40)
    add_text(s, 0.90, 5.26, 5.38, 0.30, "Pengumuman Resmi & Polling", size=12.5, bold=True, color=C_DARK)
    add_bullets(s, 0.90, 5.58, 5.38, 1.12, [
        ("Pin & Target Wilayah", "Sematkan pengumuman penting untuk seluruh daerah, desa, atau kelompok."),
        ("Polling Interaktif", "Buat jajak pendapat jadwal/kegiatan dengan rekap suara real-time."),
    ], size=9.6, spacing=5)

    add_rect(s, 6.80, 1.66, 5.88, 5.15, C_WHITE, border_color=C_BORDER, rounded=True)
    p16, sz16 = imgs["16_admin_komunitas.png"]
    add_img_fit(s, p16, sz16, 6.95, 1.80, 5.58, 3.40)
    add_text(s, 7.05, 5.26, 5.38, 0.30, "Kelola Komunitas & Approval Loker/Lapak", size=12.5, bold=True, color=C_DARK)
    add_bullets(s, 7.05, 5.58, 5.38, 1.12, [
        ("Komunitas Khusus Admin Daerah", "Pembuatan & pengelolaan grup WA resmi hanya oleh Admin Daerah (bukan Desa/Kelompok)."),
        ("Approval Loker & Lapak", "Postingan Loker & Lapak Warga hanya tayang ke anggota setelah disetujui Admin Daerah."),
    ], size=9.5, spacing=5)
    set_notes(s, "Slide ini merangkum papan pengumuman, polling, pengelolaan grup komunitas khusus Admin Daerah, serta approval tayang untuk Loker dan Lapak Warga.")

    # =========================================================================
    # SLIDE 20: ADMIN — CMS, STATISTIK, FEATURE FLAGS & WILAYAH (2x2)
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_header(s, "ADMIN · KENDALI PENUH DAERAH", "CMS Web Publik, Analitik Statistik, Feature Flags & Wilayah",
               "Seluruh kontrol strategis organisasi tersedia dalam satu dasbor tanpa perlu menyentuh kode.", page_num=21)

    quads = [
        (0.65, 1.64, "17_admin_cms.png", "CMS Web Publik (Live Split Preview)",
         "Kelola Artikel, Galeri, Kegiatan Publik, Pengurus & Tentang dengan pratinjau langsung."),
        (6.82, 1.64, "18_admin_statistik.png", "Dashboard Statistik & Grafik Kehadiran",
         "Visualisasi tren partisipasi, perbandingan antar desa/kelompok, dan rekap keaktifan."),
        (0.65, 4.34, "19_admin_pengaturan.png", "Pengaturan Fitur (Feature Flags)",
         "Admin Daerah bisa menyalakan/mematikan modul Komunitas, Loker, Lapak, dan Approval."),
        (6.82, 4.34, "20_admin_wilayah.png", "Kelola Wilayah, User Admin & QR Wilayah",
         "Atur master data Desa & Kelompok, akun pengurus berjenjang, serta cetak QR wilayah."),
    ]
    for qx, qy, qimg, qtitle, qdesc in quads:
        add_rect(s, qx, qy, 5.86, 2.54, C_WHITE, border_color=C_BORDER, rounded=True)
        qp, qsz = imgs[qimg]
        add_img_fit(s, qp, qsz, qx + 0.12, qy + 0.12, 3.50, 2.30)
        add_text(s, qx + 3.72, qy + 0.24, 2.02, 0.56, qtitle, size=11, bold=True, color=C_DARK, line_spacing=1.15)
        add_text(s, qx + 3.72, qy + 0.90, 2.02, 1.48, qdesc, size=9.2, color=C_MUTED, line_spacing=1.28)
    set_notes(s, "Empat modul strategis Admin Daerah: CMS Web Publik, Dashboard Statistik, Pengaturan Fitur (Feature Flags), dan Kelola Wilayah & User.")

    # =========================================================================
    # SLIDE 21: ARSITEKTUR TEKNOLOGI, KEAMANAN & PENUTUP (Dark)
    # =========================================================================
    s = prs.slides.add_slide(blank)
    add_bg(s, C_DARK)
    add_rect(s, 0, 0, 13.333, 0.08, C_PRIMARY)

    add_pill(s, 0.70, 0.55, "ARSITEKTUR & PENUTUP", bg_color=C_DARK_CARD, text_color=C_AMBER, width=2.25)
    add_text(s, 0.70, 0.95, 11.8, 0.58, "Fondasi Teknologi Modern, Cepat & Aman di Cloudflare Edge", size=26, bold=True, color=C_WHITE)

    tech_cards = [
        ("FRONTEND SPA", "React + Vite + TypeScript",
         "• Antarmuka mobile-first & responsif penuh\n• Client-side routing cepat (React Router)\n• 52 Avatar WebP + 52 Lencana Hall + SVG inline\n• Interactive onboarding tour (Member & Admin)\n• Split-preview editor untuk konten CMS"),
        ("BACKEND & EDGE DATA", "Hono + Drizzle + Cloudflare",
         "• Cloudflare Workers (serverless latency rendah)\n• Cloudflare D1 (SQLite edge terkelola)\n• Cloudflare R2 (penyimpanan foto & galeri)\n• Cron Trigger otomatis tiap 15 menit (Alpha)\n• Environment Staging terpisah dari Production"),
        ("KEAMANAN & TATA KELOLA", "Enterprise-Grade Controls",
         "• Isolasi RBAC 3-level (Daerah/Desa/Kelompok)\n• Komunitas & Approval Loker/Lapak di Admin Daerah\n• JWT + Google OAuth + Magic Link sekali pakai\n• Proteksi CSRF, Rate Limiting & Security Headers\n• Strict Cache-Control: no-store untuk data privat"),
    ]
    for i, (tb, th, tbody) in enumerate(tech_cards):
        tx = 0.70 + i * 4.04
        add_rect(s, tx, 1.78, 3.82, 3.35, C_DARK_CARD, border_color=C_DARK_LINE, rounded=True)
        add_text(s, tx + 0.22, 1.98, 3.38, 0.26, tb, size=8.5, bold=True, color=C_AMBER)
        add_text(s, tx + 0.22, 2.26, 3.38, 0.38, th, size=14.5, bold=True, color=C_WHITE)
        add_text(s, tx + 0.22, 2.74, 3.38, 2.25, tbody, size=9.8, color=C_LIGHT_MUTED, line_spacing=1.40)

    add_rect(s, 0.70, 5.45, 11.93, 1.38, C_PRIMARY, rounded=True)
    if os.path.exists(LOGO_PATH):
        s.shapes.add_picture(LOGO_PATH, Inches(0.95), Inches(5.68), width=Inches(0.90))
    add_text(s, 2.05, 5.66, 6.8, 0.44, "Terima Kasih — GENCAR v2 Siap Digunakan!", size=20, bold=True, color=C_WHITE)
    add_text(s, 2.05, 6.16, 7.2, 0.42, "Portal Resmi: https://gencar.my.id  ·  Muda-Mudi Daerah Cengkareng", size=11.5, color=C_TINT)
    add_text(s, 11.8, 7.08, 0.9, 0.28, f"{TOTAL_SLIDES:02d} / {TOTAL_SLIDES:02d}", size=8.5, bold=True, color=C_LIGHT_MUTED, align=PP_ALIGN.RIGHT)
    set_notes(s, "Terima kasih. GENCAR v2 siap digunakan di https://gencar.my.id untuk mendukung seluruh operasional Muda-Mudi Daerah Cengkareng.")

    prs.save(OUT_PPTX)
    shutil.copy2(OUT_PPTX, DOWNLOADS_PPTX)
    print(f"SAVED: {OUT_PPTX}")
    print(f"COPIED: {DOWNLOADS_PPTX}")
    print(f"SLIDES: {len(prs.slides)}")


if __name__ == "__main__":
    main()
