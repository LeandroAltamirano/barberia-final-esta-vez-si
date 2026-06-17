/**
 * server.js — API principal del sistema de turnos para barbería
 *
 * Stack: Node.js + Express
 * Persistencia: JSON local (backend/data/data.json)
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const nodemailer = require('nodemailer');
const dotenv = require('dotenv');
const { v4: uuidv4 } = require('uuid');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const APP_URL = (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '');

const DATA_FILE = path.join(__dirname, 'data', 'data.json');
const FRONTEND_DIST = path.join(__dirname, '..', 'frontend', 'dist');

app.use(cors());
app.use(express.json());

if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));
}

function leerDatos() {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      const dir = path.dirname(DATA_FILE);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const initialData = { 
        barberos: [], 
        turnos: [], 
        horarios: { diasHabiles: [1, 2, 3, 4, 5, 6], inicio: "09:00", fin: "20:00", duracionTurno: 30 } 
      };
      fs.writeFileSync(DATA_FILE, JSON.stringify(initialData, null, 2), 'utf-8');
      return initialData;
    }
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch (error) {
    console.error('Error al procesar data.json:', error);
    throw new Error('No se pudo leer la base de datos local.');
  }
}

function escribirDatos(datos) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(datos, null, 2), 'utf-8');
}

function validarEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validarTelefono(tel) {
  return /^[\d\s\-\+]{7,15}$/.test(tel);
}

function generarSlots(horarios) {
  const slots = [];
  const [hIni, mIni] = horarios.inicio.split(':').map(Number);
  const [hFin, mFin] = horarios.fin.split(':').map(Number);
  const inicioMin = hIni * 60 + mIni;
  const finMin = hFin * 60 + mFin;

  for (let cursor = inicioMin; cursor + horarios.duracionTurno <= finMin; cursor += horarios.duracionTurno) {
    const h = String(Math.floor(cursor / 60)).padStart(2, '0');
    const m = String(cursor % 60).padStart(2, '0');
    slots.push(`${h}:${m}`);
  }

  return slots;
}

function getCorreoConfig() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const secure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true';
  const service = process.env.SMTP_SERVICE;
  const from = process.env.SMTP_FROM || user;

  if (!host || !from) {
    return null;
  }

  return {
    from,
    transporter: nodemailer.createTransport(
      service
        ? {
            service,
            auth: user && pass ? { user, pass } : undefined,
          }
        : {
            host,
            port,
            secure,
            auth: user && pass ? { user, pass } : undefined,
          }
    ),
  };
}

function buildCancelUrl(token) {
  return `${APP_URL}/cancelar?token=${encodeURIComponent(token)}`;
}

function renderReservationEmail(turno) {
  const cancelUrl = buildCancelUrl(turno.tokenCancelacion);

  return {
    subject: 'Tu turno en la barbería quedó confirmado',
    text: [
      `Hola ${turno.cliente.nombre},`,
      '',
      `Tu turno quedó confirmado para ${turno.fecha} a las ${turno.hora}.`,
      `Barbero: ${turno.barberoNombre}`,
      '',
      `Si querés cancelarlo, entrá acá: ${cancelUrl}`,
      '',
      `Token de cancelación: ${turno.tokenCancelacion}`,
    ].join('\n'),
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1f1f1f;">
        <h2 style="margin: 0 0 12px;">Tu turno quedó confirmado</h2>
        <p style="margin: 0 0 8px;">Hola ${turno.cliente.nombre},</p>
        <p style="margin: 0 0 8px;">Tu turno quedó confirmado para <strong>${turno.fecha}</strong> a las <strong>${turno.hora}</strong>.</p>
        <p style="margin: 0 0 16px;">Barbero: <strong>${turno.barberoNombre}</strong></p>
        <p style="margin: 0 0 16px;">Si necesitás cancelarlo, hacé click en el botón de abajo:</p>
        <p style="margin: 0 0 20px;">
          <a href="${cancelUrl}"
             style="display:inline-block;background:#b8860b;color:#fff;text-decoration:none;padding:12px 18px;border-radius:999px;font-weight:700;">
            Cancelar turno
          </a>
        </p>
      </div>
    `,
    cancelUrl,
  };
}

function renderCancellationEmail(turno) {
  return {
    subject: 'Tu turno fue cancelado',
    text: [
      `Hola ${turno.cliente.nombre},`,
      '',
      `Tu turno para ${turno.fecha} a las ${turno.hora} con ${turno.barberoNombre} fue cancelado correctamente.`,
      '',
      'Si querés, podés volver a reservar desde la web.',
    ].join('\n'),
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1f1f1f;">
        <h2 style="margin: 0 0 12px;">Turno cancelado</h2>
        <p style="margin: 0 0 8px;">Hola ${turno.cliente.nombre},</p>
        <p style="margin: 0 0 8px;">Tu turno para <strong>${turno.fecha}</strong> a las <strong>${turno.hora}</strong> con <strong>${turno.barberoNombre}</strong> fue cancelado correctamente.</p>
        <p style="margin: 0;">Si querés, podés volver a reservar desde la web.</p>
      </div>
    `,
  };
}

async function enviarEmailConfirmacion(turno) {
  const config = getCorreoConfig();
  const mail = renderReservationEmail(turno);

  if (!config) {
    console.log('\n[correo] SMTP no configurado. No se envió email real de confirmación.');
    console.log(`[correo] Link de cancelación: ${mail.cancelUrl}\n`);
    return { sent: false, mode: 'console', cancelUrl: mail.cancelUrl };
  }

  await config.transporter.sendMail({
    from: config.from,
    to: turno.cliente.email,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });

  return { sent: true, mode: 'smtp', cancelUrl: mail.cancelUrl };
}

async function enviarEmailCancelacion(turno) {
  const config = getCorreoConfig();
  const mail = renderCancellationEmail(turno);

  if (!config) {
    console.log('\n[correo] SMTP no configurado. No se envió email real de cancelación.\n');
    return { sent: false, mode: 'console' };
  }

  await config.transporter.sendMail({
    from: config.from,
    to: turno.cliente.email,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });

  return { sent: true, mode: 'smtp' };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, status: 'up' });
});

app.get('/api/barberos', (_req, res) => {
  try {
    const datos = leerDatos();
    res.json({ ok: true, barberos: datos.barberos });
  } catch {
    res.status(500).json({ ok: false, error: 'Error al leer barberos' });
  }
});

app.get('/api/disponibilidad', (req, res) => {
  const { fecha, barberoId } = req.query;

  if (!fecha || !barberoId) {
    return res.status(400).json({ ok: false, error: 'Faltan parámetros: fecha y barberoId' });
  }

  const fechaObj = new Date(`${fecha}T00:00:00`);
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  if (Number.isNaN(fechaObj.getTime())) {
    return res.status(400).json({ ok: false, error: 'Fecha inválida' });
  }

  if (fechaObj < hoy) {
    return res.status(400).json({ ok: false, error: 'No se pueden reservar fechas pasadas' });
  }

  try {
    const datos = leerDatos();
    const barbero = datos.barberos.find((b) => b.id === barberoId);

    if (!barbero) {
      return res.status(404).json({ ok: false, error: 'Barbero no encontrado' });
    }

    const diaSemana = fechaObj.getDay();
    if (!datos.horarios.diasHabiles.includes(diaSemana)) {
      return res.json({ ok: true, slots: [], mensaje: 'La barbería no atiende ese día' });
    }

    const todosSlots = generarSlots(datos.horarios);
    const turnosOcupados = datos.turnos
      .filter((t) => t.fecha === fecha && t.barberoId === barberoId && t.estado === 'confirmado')
      .map((t) => t.hora);

    let slotsDisponibles = todosSlots.filter((slot) => !turnosOcupados.includes(slot));

    if (fechaObj.toDateString() === hoy.toDateString()) {
      const ahora = new Date();
      const minutosAhora = ahora.getHours() * 60 + ahora.getMinutes();
      slotsDisponibles = slotsDisponibles.filter((slot) => {
        const [h, m] = slot.split(':').map(Number);
        return h * 60 + m > minutosAhora;
      });
    }

    return res.json({ ok: true, slots: slotsDisponibles });
  } catch {
    return res.status(500).json({ ok: false, error: 'Error al calcular disponibilidad' });
  }
});

app.post('/api/turnos', async (req, res) => {
  const { barberoId, fecha, hora, cliente } = req.body;

  if (!barberoId || !fecha || !hora || !cliente) {
    return res.status(400).json({ ok: false, error: 'Faltan datos obligatorios' });
  }

  if (!cliente.nombre || !cliente.telefono || !cliente.email) {
    return res.status(400).json({ ok: false, error: 'Nombre, teléfono y email son obligatorios' });
  }

  if (!validarEmail(cliente.email)) {
    return res.status(400).json({ ok: false, error: 'Formato de email inválido' });
  }

  if (!validarTelefono(cliente.telefono)) {
    return res.status(400).json({ ok: false, error: 'Formato de teléfono inválido' });
  }

  try {
    const datos = leerDatos();
    const barbero = datos.barberos.find((b) => b.id === barberoId);

    if (!barbero) {
      return res.status(404).json({ ok: false, error: 'Barbero no encontrado' });
    }

    const conflicto = datos.turnos.find(
      (t) => t.fecha === fecha && t.hora === hora && t.barberoId === barberoId && t.estado === 'confirmado'
    );

    if (conflicto) {
      return res.status(409).json({ ok: false, error: 'Ese horario ya fue reservado. Por favor elegí otro.' });
    }

    const nuevoTurno = {
      id: uuidv4(),
      tokenCancelacion: uuidv4(),
      barberoId,
      barberoNombre: barbero.nombre,
      fecha,
      hora,
      estado: 'confirmado',
      creadoEn: new Date().toISOString(),
      cliente: {
        nombre: cliente.nombre.trim(),
        telefono: cliente.telefono.trim(),
        email: cliente.email.trim().toLowerCase(),
      },
    };

    datos.turnos.push(nuevoTurno);
    escribirDatos(datos);

    let emailInfo = { sent: false, mode: 'console', cancelUrl: buildCancelUrl(nuevoTurno.tokenCancelacion) };
    try {
      emailInfo = await enviarEmailConfirmacion(nuevoTurno);
    } catch (emailError) {
      console.error('[correo] No se pudo enviar el email de confirmación:', emailError.message);
    }

    return res.status(201).json({
      ok: true,
      mensaje: 'Turno confirmado',
      emailEnviado: emailInfo.sent,
      turno: {
        id: nuevoTurno.id,
        tokenCancelacion: nuevoTurno.tokenCancelacion,
        barberoNombre: nuevoTurno.barberoNombre,
        fecha: nuevoTurno.fecha,
        hora: nuevoTurno.hora,
        cliente: nuevoTurno.cliente,
      },
      cancelUrl: emailInfo.cancelUrl,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ ok: false, error: 'Error interno al crear el turno' });
  }
});

app.get('/api/turnos/:token', (req, res) => {
  try {
    const { token } = req.params;
    const datos = leerDatos();
    const turno = datos.turnos.find((t) => t.tokenCancelacion === token);

    if (!turno) {
      return res.status(404).json({ ok: false, error: 'Turno no encontrado' });
    }

    return res.json({ ok: true, turno });
  } catch {
    return res.status(500).json({ ok: false, error: 'Error al buscar turno' });
  }
});

app.delete('/api/turnos/:token', async (req, res) => {
  try {
    const { token } = req.params;
    const datos = leerDatos();
    const idx = datos.turnos.findIndex((t) => t.tokenCancelacion === token);

    if (idx === -1) {
      return res.status(404).json({ ok: false, error: 'Turno no encontrado' });
    }

    if (datos.turnos[idx].estado === 'cancelado') {
      return res.status(409).json({ ok: false, error: 'El turno ya estaba cancelado' });
    }

    datos.turnos[idx].estado = 'cancelado';
    datos.turnos[idx].canceladoEn = new Date().toISOString();
    escribirDatos(datos);

    try {
      await enviarEmailCancelacion(datos.turnos[idx]);
    } catch (emailError) {
      console.error('[correo] No se pudo enviar el email de cancelación:', emailError.message);
    }

    return res.json({ ok: true, mensaje: 'Turno cancelado correctamente' });
  } catch {
    return res.status(500).json({ ok: false, error: 'Error al cancelar el turno' });
  }
});

app.get('/api/admin/agenda', (req, res) => {
  const { fecha } = req.query;
  const fechaConsulta = fecha || new Date().toISOString().split('T')[0];

  try {
    const datos = leerDatos();
    const turnos = datos.turnos
      .filter((t) => t.fecha === fechaConsulta && t.estado === 'confirmado')
      .sort((a, b) => a.hora.localeCompare(b.hora));

    const agendaPorBarbero = datos.barberos.map((barbero) => ({
      barbero,
      turnos: turnos.filter((t) => t.barberoId === barbero.id),
    }));

    return res.json({
      ok: true,
      fecha: fechaConsulta,
      totalTurnos: turnos.length,
      agenda: agendaPorBarbero,
    });
  } catch {
    return res.status(500).json({ ok: false, error: 'Error al obtener la agenda' });
  }
});

app.get('/api/admin/turnos', (req, res) => {
  const { estado, desde, hasta } = req.query;

  try {
    const datos = leerDatos();
    let turnos = [...datos.turnos];

    if (estado) turnos = turnos.filter((t) => t.estado === estado);
    if (desde) turnos = turnos.filter((t) => t.fecha >= desde);
    if (hasta) turnos = turnos.filter((t) => t.fecha <= hasta);

    turnos.sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`));
    return res.json({ ok: true, total: turnos.length, turnos });
  } catch {
    return res.status(500).json({ ok: false, error: 'Error al obtener turnos' });
  }
});

// Serve the React build if it exists, falling back to the SPA entry.
app.get(/^\/(?!api).*/, (req, res, next) => {
  const indexPath = path.join(FRONTEND_DIST, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return next();
});

app.use((req, res) => {
  res.status(404).json({ ok: false, error: 'Ruta no encontrada' });
});

app.listen(PORT, () => {
  console.log('\n╔═══════════════════════════════════════════╗');
  console.log('║    🪒  Barbería Turnos — Servidor activo   ║');
  console.log('╚═══════════════════════════════════════════╝');
  console.log(`\n  API:            http://localhost:${PORT}/api/health`);
  console.log(`  Reservar turno: http://localhost:${PORT}/`);
  console.log(`  Admin:          http://localhost:${PORT}/admin`);
  console.log(`  Cancelar:       http://localhost:${PORT}/cancelar?token=<TOKEN>`);
  console.log(`  APP_URL:        ${APP_URL}`);
  console.log('\n  Esperando conexiones...\n');
});
