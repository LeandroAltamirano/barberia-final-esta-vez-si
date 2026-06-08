import React, { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'

const API_BASE = import.meta.env.VITE_API_URL ?? ''

const initialReservation = {
  barberoId: null,
  barberoNombre: null,
  fecha: '',
  hora: '',
  cliente: {
    nombre: '',
    telefono: '',
    email: '',
  },
}

function formatDateLong(dateStr) {
  if (!dateStr) return '—'
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

function formatDateShort(dateStr) {
  if (!dateStr) return '—'
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function parseTokenFromUrl() {
  const params = new URLSearchParams(window.location.search)
  return params.get('token') || ''
}

async function apiFetch(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
    ...options,
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok && !data.ok) {
    const error = data.error || 'Error inesperado'
    throw new Error(error)
  }
  return data
}

function Header() {
  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link className="logo" to="/">
          <span className="logo-icon">💈</span>
          <div>
            <span className="logo-text">Leandro</span>
            <span className="logo-sub">Barbería & Estética</span>
          </div>
        </Link>
        <nav>
          <ul className="nav-links">
            <li><Link to="/">Reservar</Link></li>
            <li><Link to="/cancelar">Cancelar turno</Link></li>
            <li><Link to="/admin">Admin</Link></li>
          </ul>
        </nav>
      </div>
    </header>
  )
}

function Shell({ children }) {
  return (
    <div className="page-wrapper">
      <Header />
      <main className="page-main">
        <div className="container">{children}</div>
      </main>
    </div>
  )
}

function Hero({ subtitle, title, description }) {
  return (
    <div className="hero">
      <p className="hero-subtitle">{subtitle}</p>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  )
}

function LoadingBlock({ text = 'Cargando...' }) {
  return (
    <div className="loading-text">
      <span className="spinner" />
      {text}
    </div>
  )
}

function Alert({ kind = 'error', children }) {
  return <div className={`alert alert-${kind} visible`}>{children}</div>
}

function ReservationPage() {
  const navigate = useNavigate()
  const [barbers, setBarbers] = useState([])
  const [loadingBarbers, setLoadingBarbers] = useState(true)
  const [step, setStep] = useState(1)
  const [error, setError] = useState('')
  const [confirmError, setConfirmError] = useState('')
  const [slotsLoading, setSlotsLoading] = useState(false)
  const [slots, setSlots] = useState([])
  const [reservation, setReservation] = useState(initialReservation)
  const [availableMessage, setAvailableMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState(null)
  const [emailStatus, setEmailStatus] = useState(null)

  const today = useMemo(() => new Date().toISOString().split('T')[0], [])

  useEffect(() => {
    let active = true

    async function loadBarbers() {
      try {
        setLoadingBarbers(true)
        const data = await apiFetch('/api/barberos')
        if (active) setBarbers(data.barberos ?? [])
      } catch (err) {
        if (active) setError(err.message)
      } finally {
        if (active) setLoadingBarbers(false)
      }
    }

    loadBarbers()
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!reservation.barberoId || !reservation.fecha) return
    let active = true

    async function loadAvailability() {
      try {
        setSlotsLoading(true)
        setAvailableMessage('')
        const data = await apiFetch(`/api/disponibilidad?fecha=${reservation.fecha}&barberoId=${reservation.barberoId}`)
        if (!active) return
        setSlots(Array.isArray(data.slots) ? data.slots : [])
        setAvailableMessage(data.mensaje || '')
      } catch (err) {
        if (active) {
          setSlots([])
          setAvailableMessage('')
          setError(err.message)
        }
      } finally {
        if (active) setSlotsLoading(false)
      }
    }

    loadAvailability()
    return () => { active = false }
  }, [reservation.barberoId, reservation.fecha])

  function selectBarber(barber) {
    setError('')
    setReservation((prev) => ({
      ...prev,
      barberoId: barber.id,
      barberoNombre: barber.nombre,
      fecha: '',
      hora: '',
    }))
    setSlots([])
    setAvailableMessage('')
    setStep(1)
  }

  function goStep(target) {
    setError('')
    setConfirmError('')
    if (target > step) {
      if (step === 1 && !reservation.barberoId) return setError('Por favor seleccioná un barbero para continuar.')
      if (step === 2 && (!reservation.fecha || !reservation.hora)) return setError('Por favor seleccioná una fecha y un horario.')
      if (step === 3) {
        const { nombre, telefono, email } = reservation.cliente
        if (nombre.trim().length < 2) return setConfirmError('El nombre debe tener al menos 2 caracteres.')
        if (!/^[\d\s\-\+]{7,15}$/.test(telefono.trim())) return setConfirmError('El teléfono tiene un formato inválido.')
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setConfirmError('El email tiene un formato inválido.')
      }
    }
    setStep(target)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function updateClient(field, value) {
    setReservation((prev) => ({
      ...prev,
      cliente: {
        ...prev.cliente,
        [field]: value,
      },
    }))
  }

  async function confirmReservation() {
    setSubmitting(true)
    setConfirmError('')
    try {
      const payload = {
        barberoId: reservation.barberoId,
        fecha: reservation.fecha,
        hora: reservation.hora,
        cliente: {
          nombre: reservation.cliente.nombre.trim(),
          telefono: reservation.cliente.telefono.trim(),
          email: reservation.cliente.email.trim(),
        },
      }

      const data = await apiFetch('/api/turnos', {
        method: 'POST',
        body: JSON.stringify(payload),
      })

      setSuccess(data.turno)
      setEmailStatus({ sent: Boolean(data.emailEnviado), cancelUrl: data.cancelUrl || '' })
      setStep(5)
    } catch (err) {
      setConfirmError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const cancelLink = success ? `${window.location.origin}/cancelar?token=${success.tokenCancelacion}` : ''

  if (success) {
    return (
      <Shell>
        <Hero
          subtitle="Reserva confirmada"
          title="Tu turno quedó listo"
          description="Copiá el enlace de cancelación por si necesitás modificarlo más tarde."
        />

        <section className="card success-card">
          <h2 className="card-title">🎉 Confirmación enviada</h2>
          <div className="confirm-box">
            <div className="confirm-row"><span>Barbero</span><span>{success.barberoNombre}</span></div>
            <div className="confirm-row"><span>Fecha</span><span>{formatDateShort(success.fecha)}</span></div>
            <div className="confirm-row"><span>Hora</span><span>{success.hora}</span></div>
            <div className="confirm-row"><span>Token</span><span className="mono">{success.tokenCancelacion}</span></div>
          </div>

          <div className="form-group">
            <label>Link de cancelación</label>
            <div className="inline-copy">
              <input readOnly value={cancelLink} />
              <button
                className="btn btn-secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(cancelLink)
                    alert('Link copiado al portapapeles')
                  } catch {
                    window.prompt('Copiá este link:', cancelLink)
                  }
                }}
              >
                Copiar
              </button>
            </div>
          </div>

          <div className="actions-row">
            <button className="btn btn-primary" onClick={() => navigate('/admin')}>Ver agenda</button>
            <button className="btn btn-secondary" onClick={() => {
              setSuccess(null)
              setEmailStatus(null)
              setReservation(initialReservation)
              setSlots([])
              setAvailableMessage('')
              setStep(1)
            }}>
              Nueva reserva
            </button>
          </div>
        </section>
      </Shell>
    )
  }

  return (
    <Shell>
      <Hero
        subtitle="Reservas online"
        title="Elegí tu turno"
        description="Seleccioná barbero, día y horario. Te enviamos la confirmación al instante."
      />

      <div className="steps-bar">
        {[
          ['1', 'Barbero'],
          ['2', 'Fecha y hora'],
          ['3', 'Tus datos'],
          ['4', 'Confirmar'],
        ].map(([n, label], index) => (
          <React.Fragment key={n}>
            <div className={`step-item ${step === index + 1 ? 'activo' : step > index + 1 ? 'completado' : ''}`}>
              <div className="step-circle">{n}</div>
              <span className="step-label">{label}</span>
            </div>
            {index < 3 && <div className="step-line" />}
          </React.Fragment>
        ))}
      </div>

      {error ? <Alert>{error}</Alert> : null}
      {confirmError ? <Alert>{confirmError}</Alert> : null}

      <div className={`step-panel ${step === 1 ? 'visible' : ''}`}>
        <section className="card">
          <h2 className="card-title">✂️ Elegí tu barbero</h2>
          {loadingBarbers ? (
            <LoadingBlock text="Cargando barberos..." />
          ) : (
            <div className="barbero-grid">
              {barbers.map((barbero) => (
                <button
                  key={barbero.id}
                  className={`barbero-card ${reservation.barberoId === barbero.id ? 'seleccionado' : ''}`}
                  onClick={() => selectBarber(barbero)}
                >
                  <div className="barbero-avatar">{barbero.foto}</div>
                  <div className="barbero-nombre">{barbero.nombre}</div>
                  <div className="barbero-esp">{barbero.especialidad}</div>
                </button>
              ))}
            </div>
          )}
        </section>

        <div className="flex-between mt-2">
          <span />
          <button className="btn btn-primary" disabled={!reservation.barberoId} onClick={() => goStep(2)}>
            Siguiente →
          </button>
        </div>
      </div>

      <div className={`step-panel ${step === 2 ? 'visible' : ''}`}>
        <section className="card">
          <h2 className="card-title">📅 Fecha y horario</h2>
          <div className="form-group">
            <label htmlFor="inputFecha">Fecha</label>
            <input
              id="inputFecha"
              type="date"
              min={today}
              value={reservation.fecha}
              onChange={(e) => {
                setError('')
                setConfirmError('')
                setReservation((prev) => ({ ...prev, fecha: e.target.value, hora: '' }))
              }}
            />
          </div>

          <div className="slots-box">
            {slotsLoading ? (
              <LoadingBlock text="Cargando horarios..." />
            ) : !reservation.fecha ? (
              <p className="no-slots">Seleccioná una fecha para ver horarios disponibles.</p>
            ) : availableMessage ? (
              <p className="no-slots">ℹ️ {availableMessage}</p>
            ) : slots.length === 0 ? (
              <p className="no-slots">No hay turnos disponibles para ese día. Probá con otra fecha.</p>
            ) : (
              <div className="slots-grid">
                {slots.map((slot) => (
                  <button
                    key={slot}
                    className={`slot-btn ${reservation.hora === slot ? 'seleccionado' : ''}`}
                    onClick={() => setReservation((prev) => ({ ...prev, hora: slot }))}
                  >
                    {slot}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <div className="flex-between mt-2">
          <button className="btn btn-secondary" onClick={() => setStep(1)}>← Volver</button>
          <button className="btn btn-primary" disabled={!reservation.fecha || !reservation.hora} onClick={() => goStep(3)}>
            Siguiente →
          </button>
        </div>
      </div>

      <div className={`step-panel ${step === 3 ? 'visible' : ''}`}>
        <section className="card">
          <h2 className="card-title">🧾 Tus datos</h2>
          <div className="grid-2">
            <div className="form-group">
              <label htmlFor="inputNombre">Nombre</label>
              <input
                id="inputNombre"
                value={reservation.cliente.nombre}
                onChange={(e) => updateClient('nombre', e.target.value)}
                placeholder="Tu nombre"
              />
            </div>

            <div className="form-group">
              <label htmlFor="inputTelefono">Teléfono</label>
              <input
                id="inputTelefono"
                value={reservation.cliente.telefono}
                onChange={(e) => updateClient('telefono', e.target.value)}
                placeholder="2622..."
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="inputEmail">Email</label>
            <input
              id="inputEmail"
              type="email"
              value={reservation.cliente.email}
              onChange={(e) => updateClient('email', e.target.value)}
              placeholder="tu@email.com"
            />
          </div>
        </section>

        <div className="flex-between mt-2">
          <button className="btn btn-secondary" onClick={() => setStep(2)}>← Volver</button>
          <button
            className="btn btn-primary"
            disabled={
              !reservation.cliente.nombre.trim() ||
              !reservation.cliente.telefono.trim() ||
              !reservation.cliente.email.trim()
            }
            onClick={() => goStep(4)}
          >
            Siguiente →
          </button>
        </div>
      </div>

      <div className={`step-panel ${step === 4 ? 'visible' : ''}`}>
        <section className="card">
          <h2 className="card-title">✅ Confirmar reserva</h2>
          <div className="confirm-box">
            <div className="confirm-row"><span>Barbero</span><span>{reservation.barberoNombre}</span></div>
            <div className="confirm-row"><span>Fecha</span><span>{formatDateShort(reservation.fecha)}</span></div>
            <div className="confirm-row"><span>Hora</span><span>{reservation.hora}</span></div>
            <div className="confirm-row"><span>Nombre</span><span>{reservation.cliente.nombre}</span></div>
            <div className="confirm-row"><span>Teléfono</span><span>{reservation.cliente.telefono}</span></div>
            <div className="confirm-row"><span>Email</span><span>{reservation.cliente.email}</span></div>
          </div>

          <button className="btn btn-primary btn-full mt-2" disabled={submitting} onClick={confirmReservation}>
            {submitting ? 'Confirmando...' : '🎉 Confirmar turno'}
          </button>
        </section>

        <div className="flex-between mt-2">
          <button className="btn btn-secondary" onClick={() => setStep(3)}>← Volver</button>
          <span />
        </div>
      </div>
    </Shell>
  )
}

function CancelPage() {
  const [token, setToken] = useState(parseTokenFromUrl())
  const [loading, setLoading] = useState(Boolean(parseTokenFromUrl()))
  const [turno, setTurno] = useState(null)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [canceling, setCanceling] = useState(false)
  const [canceled, setCanceled] = useState(false)

  async function searchByToken(tokenValue) {
    if (!tokenValue.trim()) {
      setError('Ingresá un token válido.')
      return
    }
    setLoading(true)
    setError('')
    setInfo('')
    setCanceled(false)
    try {
      const data = await apiFetch(`/api/turnos/${encodeURIComponent(tokenValue.trim())}`)
      if (data.turno?.estado === 'cancelado') {
        setTurno(null)
        setError('Este turno ya fue cancelado anteriormente.')
        return
      }
      setTurno(data.turno)
    } catch (err) {
      setTurno(null)
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (token) searchByToken(token)
    else setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function cancelTurn() {
    if (!token) return
    setCanceling(true)
    setInfo('')
    try {
      await apiFetch(`/api/turnos/${encodeURIComponent(token)}`, { method: 'DELETE' })
      setCanceled(true)
      setTurno(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setCanceling(false)
    }
  }

  return (
    <Shell>
      <Hero
        subtitle="Gestión de turno"
        title="Cancelar turno"
        description="Ingresá el token que recibiste por email, o usá el link directo."
      />

      <section className="card narrow-card">
        <h2 className="card-title">🔑 Código de cancelación</h2>

        <div className="form-group">
          <label htmlFor="tokenInput">Token de cancelación</label>
          <input
            id="tokenInput"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
          />
        </div>

        <div className="actions-row">
          <button className="btn btn-primary" onClick={() => searchByToken(token)} disabled={loading}>
            {loading ? 'Buscando...' : 'Buscar mi turno →'}
          </button>
        </div>

        {error ? <Alert>{error}</Alert> : null}
        {info ? <Alert kind="success">{info}</Alert> : null}
        {canceled ? <Alert kind="success">Turno cancelado correctamente.</Alert> : null}

        {loading ? (
          <div className="mt-2"><LoadingBlock text="Buscando tu turno..." /></div>
        ) : turno ? (
          <div className="mt-2">
            <div className="confirm-box">
              <div className="confirm-row"><span>Barbero</span><span>{turno.barberoNombre}</span></div>
              <div className="confirm-row"><span>Fecha</span><span>{formatDateShort(turno.fecha)}</span></div>
              <div className="confirm-row"><span>Hora</span><span>{turno.hora}</span></div>
              <div className="confirm-row"><span>Nombre</span><span>{turno.cliente?.nombre}</span></div>
              <div className="confirm-row"><span>Estado</span><span><span className="badge badge-verde">✓ Confirmado</span></span></div>
            </div>

            <button className="btn btn-danger btn-full mt-2" onClick={cancelTurn} disabled={canceling}>
              {canceling ? 'Cancelando...' : '❌ Sí, cancelar mi turno'}
            </button>
          </div>
        ) : null}

        {canceled ? (
          <div className="mt-2">
            <p className="no-slots">Tu turno fue cancelado. Podés volver a reservar desde la pantalla principal.</p>
            <Link className="btn btn-primary btn-full" to="/">Volver a reservar</Link>
          </div>
        ) : null}
      </section>
    </Shell>
  )
}

function AdminPage() {
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0])
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState('columnas')
  const [error, setError] = useState('')
  const [totalTurnos, setTotalTurnos] = useState(0)
  const [agenda, setAgenda] = useState([])

  async function loadAgenda(currentDate) {
    setLoading(true)
    setError('')
    try {
      const data = await apiFetch(`/api/admin/agenda?fecha=${currentDate}`)
      setAgenda(data.agenda ?? [])
      setTotalTurnos(data.totalTurnos ?? 0)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAgenda(date)
    const timer = setInterval(() => loadAgenda(date), 60_000)
    return () => clearInterval(timer)
  }, [date])

  const flattened = useMemo(() => {
    return agenda
      .flatMap((item) => item.turnos.map((turno) => ({ ...turno, barberoNombre: item.barbero.nombre })))
      .sort((a, b) => a.hora.localeCompare(b.hora))
  }, [agenda])

  return (
    <Shell>
      <Hero
        subtitle="Panel de administración"
        title="Agenda del día"
        description="Vista rápida por barbero o en formato lista."
      />

      <section className="card">
        <div className="admin-toolbar">
          <div className="form-group compact">
            <label htmlFor="dateAdmin">Fecha</label>
            <input id="dateAdmin" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>

          <div className="stats-row">
            <div className="stat-card">
              <div className="stat-numero">{totalTurnos}</div>
              <div className="stat-label">turnos totales</div>
            </div>
          </div>

          <div className="view-toggle">
            <button className={`toggle-btn ${view === 'columnas' ? 'activo' : ''}`} onClick={() => setView('columnas')}>
              Columnas
            </button>
            <button className={`toggle-btn ${view === 'lista' ? 'activo' : ''}`} onClick={() => setView('lista')}>
              Lista
            </button>
          </div>
        </div>

        {error ? <Alert>{error}</Alert> : null}
        {loading ? (
          <div className="mt-2"><LoadingBlock text="Cargando agenda..." /></div>
        ) : view === 'columnas' ? (
          <div className="admin-grid mt-2">
            {agenda.map((item) => (
              <div key={item.barbero.id} className="barbero-columna">
                <div className="barbero-header">
                  <div className="barbero-avatar">{item.barbero.foto}</div>
                  <div>
                    <div className="barbero-info-nombre">{item.barbero.nombre}</div>
                    <div className="barbero-info-count">
                      {item.turnos.length === 0 ? 'Sin turnos' : item.turnos.length === 1 ? '1 turno' : `${item.turnos.length} turnos`}
                    </div>
                  </div>
                </div>

                {item.turnos.length === 0 ? (
                  <div className="sin-turnos">Sin turnos para esta fecha</div>
                ) : (
                  item.turnos.map((turno) => (
                    <div key={turno.id} className="turno-item">
                      <div className="turno-hora">{turno.hora}</div>
                      <div>
                        <div className="turno-info-nombre">{turno.cliente.nombre}</div>
                        <div className="turno-info-tel">📞 {turno.cliente.telefono}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="table-wrap mt-2">
            <table className="tabla-turnos">
              <thead>
                <tr>
                  <th>Hora</th>
                  <th>Barbero</th>
                  <th>Cliente</th>
                  <th>Teléfono</th>
                  <th>Email</th>
                </tr>
              </thead>
              <tbody>
                {flattened.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="empty-cell">No hay turnos para esta fecha.</td>
                  </tr>
                ) : flattened.map((turno) => (
                  <tr key={turno.id}>
                    <td><strong>{turno.hora}</strong></td>
                    <td>{turno.barberoNombre}</td>
                    <td>{turno.cliente.nombre}</td>
                    <td>{turno.cliente.telefono}</td>
                    <td>{turno.cliente.email}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </Shell>
  )
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<ReservationPage />} />
      <Route path="/cancelar" element={<CancelPage />} />
      <Route path="/admin" element={<AdminPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  const location = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname, location.search])

  return <AppRoutes />
}
