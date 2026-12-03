"""App de órdenes de trabajo. Login GTask y partes abiertos del usuario."""
import logging
from functools import wraps

from flask import Flask, jsonify, render_template, request, session
from werkzeug.middleware.proxy_fix import ProxyFix

from business_central.client import (
    actualizar_orden,
    detalle_orden,
    firmar_orden,
    listar_ordenes,
    subir_adjunto_orden,
    valorar_orden,
)
from config import APP_PUBLIC_URL, HOST, PORT, SECRET_KEY
import gtask_client
import sso_auth

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("ordenes")

app = Flask(__name__)
app.secret_key = SECRET_KEY
if APP_PUBLIC_URL.startswith("https://"):
    app.config["SESSION_COOKIE_SECURE"] = True
    app.config["PREFERRED_URL_SCHEME"] = "https"
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1, x_port=1)


def _usuario():
    return session.get("user")


def _login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not _usuario():
            return jsonify({"success": False, "error": "Inicia sesión"}), 401
        return fn(*args, **kwargs)
    return wrapper


def _vista_valida(vista: str) -> str:
    if (vista or "").lower() == "supervisar":
        return "supervisar"
    return "mias"


@app.context_processor
def inject_public():
    return {
        "app_public_url": APP_PUBLIC_URL,
        "sso_enabled": sso_auth.is_sso_enabled(),
        "sso_launch_url": sso_auth.sso_launch_url(),
    }


@app.route("/health")
def health():
    return jsonify({"status": "ok"})


@app.route("/")
def index():
    return render_template("index.html", vista="mias", titulo="Mis órdenes")


@app.route("/supervisar")
def supervisar():
    return render_template("index.html", vista="supervisar", titulo="Por valorar")


@app.route("/OT-<no>")
def abrir_ot(no):
    if not _usuario():
        session["next"] = f"/OT-{no}"
    return render_template(
        "detalle.html",
        no=no,
        ot=f"OT-{no}",
        vista=request.args.get("vista", "mias"),
    )


@app.route("/api/auth/sso/status", methods=["GET"])
def auth_sso_status():
    return jsonify({"success": True, **sso_auth.sso_status_payload()})


@app.route("/api/auth/sso/exchange", methods=["POST"])
def auth_sso_exchange():
    if not sso_auth.is_sso_enabled():
        status = sso_auth.sso_status_payload()
        return jsonify(
            {
                "success": False,
                "error": "Login SSO no habilitado",
                "sso_status": status,
            }
        ), 403
    data = request.get_json(silent=True) or {}
    token = (data.get("token") or "").strip()
    try:
        payload = sso_auth.verify_exchange_token(token)
        user_data = sso_auth.build_user_data_from_sso(payload)
        session["user"] = user_data
        session["auth_method"] = "sso"
        siguiente = session.pop("next", "") or ""
        return jsonify(
            {
                "success": True,
                "user_data": user_data,
                "next": siguiente,
                "auth_method": "sso",
            }
        )
    except ValueError as exc:
        return jsonify({"success": False, "error": str(exc)}), 401


@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json() or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    if not username or not password:
        return jsonify({"success": False, "error": "Faltan credenciales"}), 400
    resultado = gtask_client.login(username, password)
    if not resultado.get("success"):
        return jsonify({"success": False, "error": resultado.get("error")}), 401
    session["user"] = resultado["user_data"]
    session["auth_method"] = "legacy"
    siguiente = session.pop("next", "") or ""
    return jsonify({
        "success": True,
        "user_data": resultado["user_data"],
        "next": siguiente,
        "auth_method": "legacy",
    })


@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"success": True})


@app.route("/api/auth-status", methods=["GET"])
def auth_status():
    user = _usuario()
    return jsonify({
        "success": True,
        "authenticated": bool(user),
        "user_data": user,
        "es_supervisor": bool(session.get("es_supervisor")),
        "next": session.get("next") or "",
    })


@app.route("/api/ordenes", methods=["GET"])
@_login_required
def api_ordenes():
    vista = _vista_valida(request.args.get("vista", "mias"))
    try:
        data = listar_ordenes(_usuario()["id"], vista)
    except Exception as exc:
        logger.exception("api_ordenes")
        return jsonify({"success": False, "error": str(exc), "ordenes": []}), 502
    if data.get("esSupervisor"):
        session["es_supervisor"] = True
    return jsonify({
        "success": data.get("success", True),
        "esSupervisor": bool(session.get("es_supervisor")),
        "ordenes": data.get("ordenes") or [],
        "error": data.get("error") or "",
    })


@app.route("/api/ordenes/<no>", methods=["GET"])
@_login_required
def api_detalle(no):
    vista = _vista_valida(request.args.get("vista", "mias"))
    try:
        data = detalle_orden(_usuario()["id"], no, vista)
    except Exception as exc:
        logger.exception("api_detalle")
        return jsonify({"success": False, "error": str(exc)}), 502
    if isinstance(data, dict) and (data.get("esSupervisor") or data.get("puedeValorar")):
        session["es_supervisor"] = True
    return jsonify(data)


@app.route("/api/ordenes/<no>", methods=["PATCH"])
@_login_required
def api_actualizar(no):
    body = request.get_json(silent=True) or {}
    lineas = body.get("lineas")
    if not isinstance(lineas, list):
        return jsonify({"success": False, "error": "Faltan las líneas de la orden"}), 400
    try:
        data = actualizar_orden(
            _usuario()["id"],
            no,
            lineas,
            finalizar=body.get("finalizar") is True,
            descripcion_ampliada=body.get("descripcion_ampliada"),
            bitacora_nueva=body.get("bitacora_nueva"),
        )
    except Exception as exc:
        logger.exception("api_actualizar")
        return jsonify({"success": False, "error": str(exc)}), 502
    return jsonify(data), (200 if data.get("success") else 400)


@app.route("/api/ordenes/<no>/adjuntos", methods=["POST"])
@_login_required
def api_adjuntos(no):
    body = request.get_json(silent=True) or {}
    contenido = (body.get("contenido") or "").strip()
    if not contenido:
        return jsonify({"success": False, "error": "Falta el contenido del archivo"}), 400
    nombre = (body.get("nombre") or body.get("filename") or "").strip()
    mime_type = (body.get("mimeType") or body.get("mime_type") or "").strip()
    tipo_medio = (body.get("tipoMedio") or body.get("tipo_medio") or "").strip()
    if not tipo_medio and mime_type.startswith("image/"):
        tipo_medio = "image"
    try:
        data = subir_adjunto_orden(
            _usuario()["id"],
            no,
            contenido,
            nombre=nombre,
            mime_type=mime_type,
            tipo_medio=tipo_medio,
        )
    except Exception as exc:
        logger.exception("api_adjuntos")
        return jsonify({"success": False, "error": str(exc)}), 502
    return jsonify(data), (200 if data.get("success") else 400)


@app.route("/api/ordenes/<no>/firmar", methods=["POST"])
@_login_required
def api_firmar(no):
    body = request.get_json(silent=True) or {}
    firma = (body.get("firma") or "").strip()
    if not firma:
        return jsonify({"success": False, "error": "Falta la firma"}), 400
    try:
        data = firmar_orden(_usuario()["id"], no, firma)
    except Exception as exc:
        logger.exception("api_firmar")
        return jsonify({"success": False, "error": str(exc)}), 502
    return jsonify(data), (200 if data.get("success") else 400)


@app.route("/api/ordenes/<no>/valorar", methods=["POST"])
@_login_required
def api_valorar(no):
    if not session.get("es_supervisor"):
        return jsonify({"success": False, "error": "Solo un supervisor puede valorar la orden"}), 403
    try:
        data = valorar_orden(_usuario()["id"], no)
    except Exception as exc:
        logger.exception("api_valorar")
        return jsonify({"success": False, "error": str(exc)}), 502
    return jsonify(data), (200 if data.get("success") else 400)


if __name__ == "__main__":
    print(f"Órdenes de trabajo — {APP_PUBLIC_URL}")
    print(f"Abre: http://{HOST}:{PORT}")
    app.run(debug=True, host=HOST, port=PORT)
