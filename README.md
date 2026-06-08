# 💈 Barbería Turnos — React + Node

Versión migrada del proyecto original a:

- **Frontend:** React + Vite
- **Backend:** Node.js + Express
- **Persistencia:** JSON local
- **Correo:** Nodemailer con enlace de cancelación por token

## Estructura

```text
barberia-turnos-react-node/
├── backend/
│   ├── package.json
│   ├── server.js
│   └── data/data.json
└── frontend/
    ├── package.json
    ├── vite.config.js
    ├── index.html
    └── src/
        ├── main.jsx
        ├── App.jsx
        └── styles.css
```

## Backend

```bash
cd backend
npm install
cp .env.example .env
npm start
```

El servidor levanta en `http://localhost:3000` por defecto.

Configurá estas variables para que el correo salga de verdad:

- `APP_URL`: URL pública donde se abre la web, por ejemplo `http://localhost:5173` en desarrollo o tu dominio final en producción.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- Opcional: `SMTP_SECURE=true` o `SMTP_SERVICE=gmail`

Si no configurás SMTP, el sistema sigue guardando el turno y deja el enlace de cancelación en consola, pero no envía correo real.

## Frontend

```bash
cd frontend
npm install
npm run dev
```

El frontend levanta en `http://localhost:5173` y reenvía `/api` al backend.

## Producción

1. `cd frontend && npm run build`
2. `cd backend && npm start`

El backend intenta servir `frontend/dist` si existe.

## Funciones conservadas

- Elegir barbero
- Elegir fecha y horario disponibles
- Cargar datos del cliente
- Confirmar turno
- Enviar correo con link para cancelar
- Cancelar turno por token
- Ver agenda diaria del admin

## API

- `GET /api/barberos`
- `GET /api/disponibilidad?fecha=YYYY-MM-DD&barberoId=b1`
- `POST /api/turnos`
- `GET /api/turnos/:token`
- `DELETE /api/turnos/:token`
- `GET /api/admin/agenda?fecha=YYYY-MM-DD`
- `GET /api/admin/turnos`
# barberia-final-esta-vez-si
