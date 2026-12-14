import os
import re
import logging
import secrets
import time
import smtplib
import ssl
import sqlite3
import json
import uuid
from pathlib import Path
from functools import wraps
from collections import defaultdict
from email.message import EmailMessage

from flask import (
    Flask, render_template, request, jsonify,
    make_response, session
)
from dotenv import load_dotenv
import requests

ENV_PATH = os.environ.get(
    'ENV_PATH',
    os.path.join(os.path.dirname(__file__), '.env')
)
load_dotenv(ENV_PATH)

app = Flask(__name__)
app.secret_key = os.environ.get('SECRET_KEY', secrets.token_hex(32))

# --- Configuration from .env ---
def get_env(name, default=''):
    value = os.environ.get(name)
    return default if value is None or value == '' else value


def get_bool_env(name, default=False):
    value = os.environ.get(name)
    if value is None or value == '':
        return default
    return value.lower() in ('1', 'true', 'yes', 'on')


SITE_DOMAIN = get_env('SITE_DOMAIN', 'https://apelsin-taxi.ru')
MAX_CHAT_URL = get_env('MAX_CHAT_URL', 'https://max.ru/u/f9LHodD0cOJwWXzvD0BUDlttlPVNEiDL9nrijMf5sTcFPYQ-b8DnRO0UN8M?clckid=ac3cce58')
if not MAX_CHAT_URL.startswith('https://max.ru/'):
    MAX_CHAT_URL = ''
METRIKA_ID = get_env('METRIKA_ID')
if not METRIKA_ID.isdigit():
    METRIKA_ID = ''
SMTP_HOST = get_env('SMTP_HOST')
SMTP_PORT = int(get_env('SMTP_PORT', '587'))
SMTP_USER = get_env('SMTP_USER')
SMTP_PASSWORD = get_env('SMTP_PASSWORD')
SMTP_USE_TLS = get_bool_env('SMTP_USE_TLS', True)
SMTP_USE_SSL = get_bool_env('SMTP_USE_SSL', False)
MAIL_FROM = get_env('MAIL_FROM', SMTP_USER)
MAIL_TO = get_env('MAIL_TO', SMTP_USER)
VKPUSH_URL = get_env('VKPUSH_URL')
# Private application storage, outside the document root (public_html).
LEAD_DIR = Path(__file__).resolve().parent / '.private-leads'
UTM_KEYS = ('utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id')


# --- Logging ---
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s'
)
logger = logging.getLogger(__name__)

# --- Rate Limiting (in-memory, per IP) ---
rate_limit_store = defaultdict(list)
RATE_LIMIT_MAX = 3          # max requests
RATE_LIMIT_WINDOW = 600     # per 10 minutes (seconds)


def rate_limited(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        ip = request.headers.get('X-Forwarded-For', request.remote_addr)
        if ip:
            ip = ip.split(',')[0].strip()
        now = time.time()
        # Clean old entries
        rate_limit_store[ip] = [
            t for t in rate_limit_store[ip]
            if now - t < RATE_LIMIT_WINDOW
        ]
        if len(rate_limit_store[ip]) >= RATE_LIMIT_MAX:
            return jsonify({'error': 'Too many requests'}), 429
        rate_limit_store[ip].append(now)
        return f(*args, **kwargs)
    return decorated


# --- CSRF Token ---
@app.before_request
def generate_csrf_token():
    if 'csrf_token' not in session:
        session['csrf_token'] = secrets.token_hex(32)


@app.context_processor
def inject_csrf():
    return dict(
        csrf_token=session.get('csrf_token', ''),
        site_domain=SITE_DOMAIN,
        max_chat_url=MAX_CHAT_URL,
        metrika_id=METRIKA_ID
    )


def verify_csrf(token):
    return token and token == session.get('csrf_token')


# --- Security Headers ---
@app.after_request
def set_security_headers(response):
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'SAMEORIGIN'
    response.headers['X-XSS-Protection'] = '1; mode=block'
    response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    response.headers['Permissions-Policy'] = (
        'camera=(), microphone=(), geolocation=(), payment=()'
    )
    if request.is_secure:
        response.headers['Strict-Transport-Security'] = (
            'max-age=31536000; includeSubDomains'
        )
    return response


# --- Input Validation ---
def sanitize(text, max_len=100):
    if not text:
        return ''
    text = text.strip()[:max_len]
    text = re.sub(r'[<>&"\']', '', text)
    return text


def validate_name(name):
    name = sanitize(name, 50)
    if not name or len(name) < 2:
        return None
    if not re.match(r'^[A-Za-zА-Яа-яЁё\s]+$', name):
        return None
    return name


def validate_phone(phone):
    digits = re.sub(r'\D', '', phone or '')
    if len(digits) < 11 or len(digits) > 15:
        return None
    return digits


def validate_city(city):
    city = sanitize(city, 50)
    if not city or len(city) < 2:
        return None
    if not re.match(r'^[A-Za-zА-Яа-яЁё\s\-]+$', city):
        return None
    return city


# --- Email Sending ---
def format_phone(phone):
    if len(phone) == 11 and phone.startswith('7'):
        return f'+7 ({phone[1:4]}) {phone[4:7]}-{phone[7:9]}-{phone[9:11]}'
    if not phone.startswith('+'):
        return f'+{phone}'
    return phone


def build_lead_text(name, phone, city, utm=None, lead_id=None):
    text = (
        "Новая заявка с сайта Таксопарк Апельсин (apelsin-taxi.ru). Официальный партнер Яндекс Такси\n\n"
        f"Имя: {name}\n"
        f"Телефон: {format_phone(phone)}\n"
        f"Город: {city}\n"
        f"Источник: {SITE_DOMAIN}\n"
        "Оффер: Начинайте работать БЕЗ КОМИССИИ парка!\n"
        "Подробности акции уточняйте при подключении.\n"
        "Подключаем только парковых самозанятых и ИП."
    )

    if lead_id:
        text += f"\n\nID заявки: {lead_id}"
    if utm:
        text += "\n" + "\n".join(f"{key}: {value}" for key, value in utm.items())
    return text


def send_to_email(name, phone, city, utm=None, lead_id=None):
    if not SMTP_HOST or not MAIL_FROM or not MAIL_TO:
        logger.warning('Email credentials are not configured')
        return False

    message = EmailMessage()
    message['Subject'] = (
        f'Заявка Таксопарк Апельсин (apelsin-taxi.ru): {name}, {city}'
    )
    message['From'] = MAIL_FROM
    message['To'] = MAIL_TO
    message.set_content(build_lead_text(name, phone, city, utm, lead_id))

    try:
        smtp_class = smtplib.SMTP_SSL if SMTP_USE_SSL else smtplib.SMTP
        with smtp_class(SMTP_HOST, SMTP_PORT, timeout=10) as smtp:
            if SMTP_USE_TLS and not SMTP_USE_SSL:
                smtp.starttls(context=ssl.create_default_context())
            if SMTP_USER and SMTP_PASSWORD:
                smtp.login(SMTP_USER, SMTP_PASSWORD)
            refused = smtp.send_message(message)
            if refused:
                logger.warning("Email recipients partially refused")
                return False
        logger.info('Lead sent to email')
        return True
    except (OSError, smtplib.SMTPException) as e:
        logger.error('Email send failed: %s (%s)', type(e).__name__, getattr(e, 'smtp_code', ''))
        return False


def send_to_vkpush(name, phone, city):
    if not VKPUSH_URL:
        logger.warning('VKPUSH_URL is not configured')
        return False
    payload = {
        'name': name,
        'phone': format_phone(phone),
        'city': city,
        'source': SITE_DOMAIN,
    }
    try:
        resp = requests.post(VKPUSH_URL, json=payload, timeout=10)
        data = resp.json()
        ok = resp.ok and isinstance(data, dict) and data.get('ok') is True
        if ok:
            logger.info('Lead sent to vkpush')
        else:
            logger.error(
                f'vkpush bad response {resp.status_code}'
            )
        return ok
    except (requests.RequestException, ValueError) as e:
        logger.error('vkpush send failed: %s', type(e).__name__)
        return False


# --- Durable lead storage ---
def read_utm(form):
    return {key: value for key in UTM_KEYS
            if (value := re.sub(r'[\x00-\x1f\x7f]', '', form.get(key, '')).strip()[:250])}


def lead_db():
    LEAD_DIR.mkdir(mode=0o700, exist_ok=True)
    LEAD_DIR.chmod(0o700)
    path = LEAD_DIR / 'leads.sqlite3'
    fd = os.open(path, os.O_CREAT | os.O_RDWR, 0o600)
    os.close(fd)
    path.chmod(0o600)
    db = sqlite3.connect(path, timeout=5)
    db.execute("""CREATE TABLE IF NOT EXISTS leads (
        id TEXT PRIMARY KEY, created_at INTEGER NOT NULL,
        name TEXT NOT NULL, phone TEXT NOT NULL, city TEXT NOT NULL,
        utm TEXT NOT NULL, vkpush INTEGER, email INTEGER
    )""")
    return db


def save_lead(lead_id, name, phone, city, utm):
    db = lead_db()
    try:
        with db:
            # Keep recent delivered leads for 30 days; retain undelivered leads for manual follow-up.
            db.execute('DELETE FROM leads WHERE created_at < ? AND (vkpush = 1 OR email = 1)', (int(time.time()) - 30 * 86400,))
            cur = db.execute('INSERT OR IGNORE INTO leads VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)',
                             (lead_id, int(time.time()), name, phone, city, json.dumps(utm, ensure_ascii=False)))
            if cur.rowcount:
                return True, None
            row = db.execute('SELECT name, phone, city, vkpush, email FROM leads WHERE id = ?', (lead_id,)).fetchone()
            if row[:3] != (name, phone, city):
                return False, 'conflict'
            return False, bool(row[3] or row[4])
    finally:
        db.close()


def update_delivery(lead_id, channel, success):
    # Column names only come from these fixed strings.
    if channel not in ('vkpush', 'email'):
        raise ValueError('Unknown channel')
    try:
        db = lead_db()
        try:
            with db:
                db.execute(f'UPDATE leads SET {channel} = ? WHERE id = ?', (int(success), lead_id))
        finally:
            db.close()
    except (OSError, sqlite3.Error) as e:
        logger.error('Cannot record delivery status: %s', type(e).__name__)


# --- Routes ---
@app.route('/')
def index():
    return render_template('index.html')


@app.route('/privacy')
def privacy():
    return render_template('privacy.html')


@app.route('/connect')
def connect():
    return render_template('connect.html')


@app.route('/send', methods=['POST'])
@rate_limited
def send():
    csrf_token = request.form.get('csrf_token', '')
    if not verify_csrf(csrf_token):
        return jsonify({'error': 'Invalid CSRF token'}), 403

    name = validate_name(request.form.get('name', ''))
    phone = validate_phone(request.form.get('phone', ''))
    city = validate_city(request.form.get('city', ''))

    if not name or not phone or not city:
        return jsonify({'error': 'Invalid input'}), 400

    if request.form.get('privacy') != 'on':
        return jsonify({'error': 'Consent required'}), 400

    utm = read_utm(request.form)
    try:
        lead_id = str(uuid.UUID(request.form.get('lead_id', '')))
    except (ValueError, AttributeError):
        lead_id = str(uuid.uuid4())

    saved = False
    try:
        created, existing = save_lead(lead_id, name, phone, city, utm)
        saved = True
        if not created:
            if existing == 'conflict':
                return jsonify({'error': 'Lead ID conflict'}), 409
            return jsonify({'status': 'ok', 'lead_id': lead_id,
                            'delivered': existing, 'duplicate': True}), 200 if existing else 202
    except (OSError, sqlite3.Error) as e:
        # Do not break the original delivery channels if local storage is unavailable.
        logger.error('Cannot save lead: %s', type(e).__name__)

    vkpush_ok = send_to_vkpush(name, phone, city)
    if saved:
        update_delivery(lead_id, 'vkpush', vkpush_ok)
    email_ok = send_to_email(name, phone, city, utm, lead_id)
    if saved:
        update_delivery(lead_id, 'email', email_ok)
    delivered = vkpush_ok or email_ok
    if saved or delivered:
        return jsonify({'status': 'ok', 'lead_id': lead_id,
                        'delivered': delivered, 'stored': saved}), 200 if delivered else 202
    return jsonify({'error': 'Send failed'}), 500


@app.route('/robots.txt')
def robots():
    content = (
        "User-agent: *\n"
        "Allow: /\n"
        "Disallow: /send\n"
        f"\nSitemap: {SITE_DOMAIN}/sitemap.xml\n"
    )
    response = make_response(content)
    response.headers['Content-Type'] = 'text/plain; charset=utf-8'
    return response


@app.route('/sitemap.xml')
def sitemap():
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        '    <url>\n'
        f'        <loc>{SITE_DOMAIN}/</loc>\n'
        '        <changefreq>weekly</changefreq>\n'
        '        <priority>1.0</priority>\n'
        '    </url>\n'
        '    <url>\n'
        f'        <loc>{SITE_DOMAIN}/privacy</loc>\n'
        '        <changefreq>yearly</changefreq>\n'
        '        <priority>0.3</priority>\n'
        '    </url>\n'
        '    <url>\n'
        f'        <loc>{SITE_DOMAIN}/connect</loc>\n'
        '        <changefreq>monthly</changefreq>\n'
        '        <priority>0.6</priority>\n'
        '    </url>\n'
        '</urlset>\n'
    )
    response = make_response(xml)
    response.headers['Content-Type'] = 'application/xml; charset=utf-8'
    return response


@app.errorhandler(404)
def page_not_found(_e):
    return render_template('404.html'), 404


@app.errorhandler(500)
def internal_error(_e):
    return render_template('404.html'), 500


if __name__ == '__main__':
    debug = os.environ.get('FLASK_DEBUG', 'false').lower() == 'true'
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=debug)
