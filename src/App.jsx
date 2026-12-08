import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react'
import { Gamepad2, Link2, Search, ExternalLink, Power, Terminal, RotateCw, Settings, NotebookPen, Brain, LayoutGrid, StickyNote, Clapperboard, MoreHorizontal, Server as ServerIcon } from 'lucide-react'
import Header from './components/Header.jsx'
import MachineCard from './components/MachineCard.jsx'
import NowPlayingPanel from './components/NowPlayingPanel.jsx'
import QueuePanel from './components/QueuePanel.jsx'
import StorageTab from './components/StorageTab.jsx'
import ServicesTab from './components/ServicesTab.jsx'
import TautulliPanel from './components/TautulliPanel.jsx'
import SeerrPanel from './components/SeerrPanel.jsx'
import NewsPanel from './components/NewsPanel.jsx'
import GotifyPanel from './components/GotifyPanel.jsx'
import SshPasswordModal from './components/SshPasswordModal.jsx'
import BottomDock from './components/BottomDock.jsx'
import Sidebar from './components/Sidebar.jsx'
import { setLocale } from './locale.js'
import { lang, t, tn } from './i18n.js'
import LoginModal from './components/LoginModal.jsx'
import { isRunning } from './components/ContainerList.jsx'
import HomeTab from './components/HomeTab.jsx'
import { RecentlyAdded, ContinueWatching, WatchStats } from './components/PlexShelves.jsx'
import { orderedTabs, homeWidgets } from './layout.js'
import usePhone from './usePhone.js'

// Loaded on demand: the terminal (xterm), the assistant, the board, Settings,
// notes and agenda, games and the command palette are not needed to show the
// dashboard, so they arrive in their own files once the page is up.
const OllamaDrawer   = lazy(() => import('./components/OllamaDrawer.jsx'))
const KanbanBoard    = lazy(() => import('./components/KanbanBoard.jsx'))
const GamesPanel     = lazy(() => import('./components/GamesPanel.jsx'))
const TerminalModal  = lazy(() => import('./components/TerminalModal.jsx'))
const LeftPanel      = lazy(() => import('./components/LeftPanel.jsx'))
const RightPanel     = lazy(() => import('./components/RightPanel.jsx'))
const CommandPalette = lazy(() => import('./components/CommandPalette.jsx'))

const POLL_MS = 30_000

async function get(url) {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export default function App() {
  const [remoteConfig, setRemoteConfig] = useState(null)
  const [services,     setServices]     = useState({})
  const [glances,      setGlances]      = useState({})
  const [cpuHistory,   setCpuHistory]   = useState({})
  const [ollamaModels, setOllamaModels] = useState([])
  const [ollamaActive, setOllamaActive] = useState([])
  const [extras,       setExtras]       = useState({})
  const [nowPlaying,   setNowPlaying]   = useState([])
  const [radarrQueue,  setRadarrQueue]  = useState([])
  const [sonarrQueue,  setSonarrQueue]  = useState([])
  const [qbitQueue,      setQbitQueue]      = useState([])
  const [tautulliActivity, setTautulliActivity] = useState(null)
  const [tautulliHistory,  setTautulliHistory]  = useState(null)
  const [gamesWishlist,    setGamesWishlist]    = useState([])
  const [links,            setLinks]            = useState([])
  const [dockerData,       setDockerData]       = useState({})
  const [diskLabels,       setDiskLabels]       = useState({})
  const [systemStats,      setSystemStats]      = useState(null)
  const [todos,        setTodos]        = useState([])
  const [events,       setEvents]       = useState([])
  const [releases,     setReleases]     = useState([])
  const [lastUpdated,  setLastUpdated]  = useState(null)
  const [activeTab,    setActiveTab]    = useState(() => localStorage.getItem('active-tab') ?? 'servers')
  const [termDevice,   setTermDevice]   = useState(null)
  const [leftOpen,     setLeftOpen]     = useState(false)
  const [rightOpen,    setRightOpen]    = useState(false)
  const [ollamaOpen,   setOllamaOpen]   = useState(false)
  const [kanbanOpen,   setKanbanOpen]   = useState(false)
  const [mediaQuery,   setMediaQuery]   = useState('')
  const [pollMs,       setPollMs]       = useState(() => {
    const s = localStorage.getItem('poll-interval')
    return s ? parseInt(s) : POLL_MS
  })
  const [gotifyCount,  setGotifyCount]  = useState(0)
  const [sshPromptDevice, setSshPromptDevice] = useState(null)
  const [cmdkOpen,     setCmdkOpen]     = useState(false)
  const [openGame,     setOpenGame]     = useState(null)   // appid to open in GamesPanel
  const [toast,        setToast]        = useState(null)
  const [chatPrefill,  setChatPrefill]  = useState(null)
  const [moreOpen,     setMoreOpen]     = useState(false)   // phone: overflow tabs sheet
  const phone = usePhone()

  // Mount the panels (closed) once the browser is idle, so their code loads
  // after the dashboard and they still slide in on first open
  const [extrasReady, setExtrasReady] = useState(false)
  useEffect(() => {
    const idle = window.requestIdleCallback ?? (fn => setTimeout(fn, 300))
    const cancel = window.cancelIdleCallback ?? clearTimeout
    const id = idle(() => setExtrasReady(true), { timeout: 1500 })
    return () => cancel(id)
  }, [])
  const prevServices = useRef({})
  const pollRef      = useRef(null)
  // Ref keeps the latest device list accessible inside fetchAll without re-creating it
  const devicesRef = useRef([])
  const servicesRef = useRef([])
  // Devices the user chose "Skip" on — don't re-prompt until page reload
  const sshDismissedRef = useRef(new Set())

  const fetchConfig = useCallback(() =>
    fetch('/api/config').then(r => r.json()).then(data => {
      setLocale(data.region?.locale || (lang() === 'fr' ? 'fr' : undefined))
      setRemoteConfig(data)
      devicesRef.current = data.devices ?? []
      servicesRef.current = data.services ?? []
    }).catch(() => {}), [])

  // Todos + events + games — fetched once on mount, refreshed after mutations
  const fetchTodos  = () => get('/api/todos').then(d => d && setTodos(d))
  const fetchEvents = () => get('/api/events').then(d => d && setEvents(d))
  const fetchReleases = () => get('/api/releases').then(d => d && setReleases(d))
  const fetchGames  = () => get('/api/games').then(d => d && setGamesWishlist(d))
  const fetchLinks  = () => get('/api/links').then(d => d && setLinks(d))

  const addTodo    = async (text) => { await fetch('/api/todos', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({text}) }); fetchTodos() }
  const toggleTodo = async (id, done) => { await fetch(`/api/todos/${id}`, { method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({done}) }); fetchTodos() }
  const deleteTodo = async (id) => { await fetch(`/api/todos/${id}`, { method:'DELETE' }); fetchTodos() }

  const addEvent             = async (ev) => { await fetch('/api/events', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(ev) }); fetchEvents() }
  const deleteEvent          = async (id) => { await fetch(`/api/events/${id}`, { method:'DELETE' }); fetchEvents() }
  const editEvent            = async (id, data) => { await fetch(`/api/events/${id}`, { method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data) }); fetchEvents() }
  const importEvents         = async (text) => { const r = await fetch('/api/events/import', { method:'POST', headers:{'Content-Type':'text/calendar'}, body:text }); fetchEvents(); return r.ok ? r.json() : null }
  const editEventOccurrence  = async (templateId, instanceDate, data) => { await fetch(`/api/events/${templateId}/except`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ instanceDate, ...data }) }); fetchEvents() }

  // Request notification permission once on load
  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission()
    }
  }, [])

  // Machine stats (Glances): 7 slots per device, in glancesIds order
  const applyGlances = useCallback((glancesIds, glancesFlat) => {
    // Build glances and cpuHistory keyed by device id (7 slots per device)
    const newGlances = {}
    const newDocker  = {}
    glancesIds.forEach((id, i) => {
      newGlances[id] = {
        cpu:     glancesFlat[i * 7]     ?? null,
        mem:     glancesFlat[i * 7 + 1] ?? null,
        fs:      glancesFlat[i * 7 + 2] ?? null,
        network: glancesFlat[i * 7 + 3] ?? null,
        sensors: glancesFlat[i * 7 + 4] ?? null,
        uptime:  glancesFlat[i * 7 + 5] ?? null,
      }
      const docker = glancesFlat[i * 7 + 6]
      if (docker && !docker.error && Array.isArray(docker)) newDocker[id] = docker
    })
    setGlances(newGlances)
    setDockerData(newDocker)

    // Windows drive labels (Glances has no volume-label field) — only worth
    // asking for on machines whose fs list actually has drive-letter mounts.
    // The backend caches the SSH+PowerShell lookup, so polling this every
    // tick is cheap after the first hit. A 401 means SSH key auth didn't
    // work — prompt the user for a password once (unless already skipped).
    const windowsIds = glancesIds.filter(id => {
      const fsData = newGlances[id]?.fs
      const list   = Array.isArray(fsData) ? fsData : (fsData ? [fsData] : [])
      return list.some(p => /^[a-z]:\\?$/i.test(p.device_name || ''))
    })
    if (windowsIds.length) {
      Promise.all(windowsIds.map(async id => {
        try {
          const res = await fetch(`/api/disk-labels/${id}`)
          if (res.status === 401) return [id, 'auth-required']
          if (!res.ok) return [id, null]
          return [id, await res.json()]
        } catch { return [id, null] }
      })).then(pairs => {
        setDiskLabels(prev => {
          const next = { ...prev }
          for (const [id, d] of pairs) if (d && d !== 'auth-required') next[id] = d
          return next
        })
        const needsAuth = pairs.find(([id, d]) => d === 'auth-required' && !sshDismissedRef.current.has(id))
        if (needsAuth) {
          setSshPromptDevice(prev => prev ?? devicesRef.current.find(dev => dev.id === needsAuth[0]) ?? null)
        }
      })
    }

    setCpuHistory(prev => {
      const next = { ...prev }
      glancesIds.forEach((id, i) => {
        const cpu = glancesFlat[i * 7]
        const arr = prev[id] ?? []
        next[id] = cpu && !cpu.error
          ? [...arr.slice(-29), cpu.total ?? cpu.user ?? 0]
          : arr
      })
      return next
    })

  }, [])

  const fetchAll = useCallback(async () => {
    const devices = devicesRef.current
    fetchReleases()  // cached server-side for 15 min, so this is cheap

    const glancesIds = devices.map(d => d.id)

    // Each group shows as soon as it lands: a service that's down can take
    // seconds to time out, and status and machine stats shouldn't wait for it.
    const applyServices = svcData => {
      if (!svcData) return
      // Down alerts — fire when a service transitions online → offline
      const prev = prevServices.current
      for (const [id, state] of Object.entries(svcData)) {
        if (prev[id]?.online === true && state.online === false) {
          if (Notification.permission === 'granted') {
            const svc = servicesRef.current.find(s => s.id === id)
            new Notification(t('⚠️ {name} went offline', { name: svc?.name ?? id }), { body: t('Check your home dashboard') })
          }
        }
      }
      prevServices.current = svcData
      setServices(svcData)
    }
    const glancesDone = Promise.all(glancesIds.flatMap(id => [
      get(`/api/glances/${id}/cpu`),
      get(`/api/glances/${id}/mem`),
      get(`/api/glances/${id}/fs`),
      get(`/api/glances/${id}/network`),
      get(`/api/glances/${id}/sensors`),
      get(`/api/glances/${id}/uptime`),
      get(`/api/glances/${id}/containers`),
    ])).then(glancesFlat => applyGlances(glancesIds, glancesFlat))

    const results = await Promise.all([
      get('/api/services').then(d => { applyServices(d); return d }),
      get('/api/ollama/models'),
      get('/api/ollama/running'),
      get('/api/radarr/stats'),
      get('/api/sonarr/stats'),
      get('/api/plex/sessions'),
      get('/api/plex/now-playing'),
      get('/api/radarr/queue'),
      get('/api/sonarr/queue'),
      get('/api/qbittorrent/queue'),
      get('/api/tautulli/activity'),
      get('/api/tautulli/history'),
      get('/api/system'),
    ])

    const [
      svcData, ollamaModelsData, ollamaRunningData,
      radarrData, sonarrData, plexData,
      nowPlayingData, radarrQueueData, sonarrQueueData, qbitQueueData,
      tautulliActivityData, tautulliHistoryData, systemData,
    ] = results

    if (ollamaModelsData?.models)  setOllamaModels(ollamaModelsData.models)
    if (ollamaRunningData?.models) setOllamaActive(ollamaRunningData.models)
    if (nowPlayingData?.sessions)  setNowPlaying(nowPlayingData.sessions)
    if (radarrQueueData?.records)  setRadarrQueue(radarrQueueData.records)
    if (sonarrQueueData?.records)  setSonarrQueue(sonarrQueueData.records)
    if (qbitQueueData?.records)    setQbitQueue(qbitQueueData.records)
    if (tautulliActivityData && !tautulliActivityData.error) setTautulliActivity(tautulliActivityData)
    if (tautulliHistoryData  && !tautulliHistoryData.error)  setTautulliHistory(tautulliHistoryData)
    if (systemData           && !systemData.error)           setSystemStats(systemData)

    setExtras({
      radarr: radarrData && !radarrData.error ? radarrData : null,
      sonarr: sonarrData && !sonarrData.error ? sonarrData : null,
      plex:   plexData   && !plexData.error   ? plexData   : null,
    })

    await glancesDone
    setLastUpdated(new Date())
  }, [])

  // Fetch config first (populates devicesRef), then start polling.
  // Pause the interval while the browser tab is hidden; resume on focus.
  useEffect(() => {
    fetchTodos()
    fetchEvents()
    fetchReleases()
    fetchGames()
    fetchLinks()
    fetchConfig().then(fetchAll)
    pollRef.current = setInterval(fetchAll, pollMs)

    const handleVisibility = () => {
      if (document.hidden) {
        clearInterval(pollRef.current)
        pollRef.current = null
      } else {
        fetchAll()
        pollRef.current = setInterval(fetchAll, pollMs)
      }
    }

    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      clearInterval(pollRef.current)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [fetchAll, fetchConfig, pollMs])

  // All machines come from the server (Settings → Devices), no hardcoding
  const enrichedMachines = remoteConfig?.devices ?? []

  const serviceList = remoteConfig?.services ?? []

  const machineServices = (machineId) =>
    serviceList
      .filter(s => s.machine === machineId)
      .map(s => {
        let extra = null
        if (s.template === 'radarr' && extras.radarr) extra = tn(extras.radarr.movieCount, '{n} movie', '{n} movies')
        if (s.template === 'sonarr' && extras.sonarr) extra = t('{n} series', { n: extras.sonarr.seriesCount })
        if (s.template === 'plex'   && extras.plex)   extra = tn(extras.plex.activeSessions, '{n} stream', '{n} streams')
        // The AI service the chat is actually using shows the model count
        if (remoteConfig?.ai?.online && s.name === remoteConfig.ai.backend && ollamaModels.length) extra = tn(ollamaModels.length, '{n} model', '{n} models')
        return {
          ...s,
          status: services[s.id] ?? null,
          since:  services[s.id]?.since ?? null,
          extra,
        }
      })

  const totalOnline  = Object.values(services).filter(s => s?.online).length
  const totalCount   = Object.keys(services).length
  // Services and machines are counted apart so every label says which it means
  const svcStatus    = Object.entries(services).filter(([id]) => !id.startsWith('device_')).map(([, s]) => s)
  const svcOnline    = svcStatus.filter(s => s?.online).length
  const devStatus    = Object.entries(services).filter(([id]) => id.startsWith('device_')).map(([, s]) => s)
  const devDown      = devStatus.filter(s => !s?.online).length
  const activeTodos  = todos.filter(t => !t.done).length
  const mediaCount   = nowPlaying.length + radarrQueue.length + sonarrQueue.length + qbitQueue.length

  const switchTab = (tab) => { setActiveTab(tab); localStorage.setItem('active-tab', tab) }

  // Tabs in the saved order; a hidden or unknown saved tab falls back to the first visible one
  const visibleTabs = orderedTabs(remoteConfig?.layout).filter(t => !t.hidden)
  const currentTab  = visibleTabs.some(t => t.id === activeTab) ? activeTab : visibleTabs[0]?.id
  // Counts mean "needs a look": live media, games on sale, unread notifications
  const tabBadges   = { media: mediaCount, games: gamesWishlist.filter(g => g.onSale).length, news: gotifyCount }
  // Phone: the bottom bar fits 4 tabs; the rest go in the "More" sheet
  const PHONE_TABS  = 4
  const barTabs     = phone && visibleTabs.length > PHONE_TABS + 1 ? visibleTabs.slice(0, PHONE_TABS) : visibleTabs
  const moreTabs    = visibleTabs.slice(barTabs.length)

  // Phone only: bottom tab bar (desktop navigates with the sidebar)
  const tabBar = (
    <nav className="tab-bar">
      {barTabs.map(({ id, label, Icon }) => (
        <button
          key={id}
          className={`tab-btn${currentTab === id ? ' tab-active' : ''}`}
          onClick={() => switchTab(id)}
        >
          <Icon size={13} />
          <span>{label}</span>
          {tabBadges[id] > 0 && <span className="tab-badge">{tabBadges[id]}</span>}
        </button>
      ))}
      {moreTabs.length > 0 && (
        <button
          className={`tab-btn${moreTabs.some(t => t.id === currentTab) ? ' tab-active' : ''}`}
          onClick={() => setMoreOpen(true)}
        >
          <MoreHorizontal size={13} />
          <span>{moreTabs.find(t => t.id === currentTab)?.label ?? t('More')}</span>
        </button>
      )}
    </nav>
  )

  const renderMachines = () => remoteConfig && enrichedMachines.length === 0 ? (
    <div className="glass-card servers-empty">
      <span className="servers-empty-icon"><ServerIcon size={20} /></span>
      <h2>{t('No machines yet')}</h2>
      <p>{t('Add your server, NAS or Mac in Settings, under Devices, to see its CPU, memory, disks, containers and services here.')}</p>
      <button type="button" className="servers-empty-btn" onClick={openLeft}><Settings size={14} />{t('Open Settings')}</button>
    </div>
  ) : (
    <div className="machines-grid">
      {enrichedMachines.map(machine => (
        <MachineCard
          key={machine.id}
          machine={machine}
          services={machineServices(machine.id)}
          glances={glances[machine.id] ?? {}}
          cpuHistory={cpuHistory[machine.id] ?? []}
          docker={dockerData[machine.id] ?? null}
          models={machine.id === remoteConfig?.ai?.device ? ollamaModels : undefined}
          running={machine.id === remoteConfig?.ai?.device ? ollamaActive : undefined}
          pingStatus={services[`device_${machine.id}`] ?? null}
          noStats={machineServices(machine.id).length === 0}
          onOpenTerminal={() => setTermDevice(machine)}
          onChanged={fetchAll}
        />
      ))}
    </div>
  )

  const plexUrl = serviceList.find(s => s.template === 'plex')?.url

  const renderNowPlaying = () => tautulliActivity
    ? <TautulliPanel activity={tautulliActivity} history={tautulliHistory} query={mediaQuery} />
    : <NowPlayingPanel sessions={nowPlaying} query={mediaQuery} />

  const openLeft  = () => { setLeftOpen(true);  setRightOpen(false) }
  const openRight = () => { setRightOpen(true); setLeftOpen(false)  }

  const submitSshPassword = async (password) => {
    const device = sshPromptDevice
    if (!device) return false
    try {
      const res = await fetch(`/api/disk-labels/${device.id}`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ password }),
      })
      if (!res.ok) return false
      const data = await res.json()
      setDiskLabels(prev => ({ ...prev, [device.id]: data }))
      setSshPromptDevice(null)
      return true
    } catch {
      return false
    }
  }

  // ── Command palette (⌘K) ──────────────────────────────────────────────────
  useEffect(() => {
    const onKey = e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setCmdkOpen(o => !o) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Esc closes the open panel. Not while typing: fields use it to cancel an edit.
  useEffect(() => {
    const onKey = e => {
      if (e.key !== 'Escape' || e.target.closest?.('input, textarea, select, [contenteditable]')) return
      setKanbanOpen(false); setOllamaOpen(false); setLeftOpen(false); setRightOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const showToast = (text, error = false) => {
    setToast({ text, error })
    setTimeout(() => setToast(t => (t?.text === text ? null : t)), 3500)
  }

  const openUrl = url => window.open(url, '_blank', 'noopener')

  const containerCommand = async (device, name, action) => {
    showToast(action === 'restart' ? t('Restarting {name}…', { name }) : action === 'stop' ? t('Stopping {name}…', { name }) : t('Starting {name}…', { name }))
    try {
      const res = await fetch(`/api/containers/${device.id}/${encodeURIComponent(name)}/${action}`, { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (res.status === 401) return showToast(t('SSH to {name} needs a password — use the container\'s controls on the Servers tab once', { name: device.name }), true)
      if (!res.ok) return showToast(t('{name}: {error}', { name, error: data.error || t('failed') }), true)
      showToast(action === 'restart' ? t('{name}: restart done', { name }) : action === 'stop' ? t('{name}: stop done', { name }) : t('{name}: start done', { name }))
      fetchAll()
    } catch (e) { showToast(e.message, true) }
  }

  const commandItems = [
    ...serviceList.filter(s => s.url).map(s => ({
      id: `svc-${s.id}`, section: t('Services'), label: t('Open {name}', { name: s.name }), icon: ExternalLink, color: s.color,
      hint: services[s.id] ? (services[s.id].online ? t('up') : t('down')) : null, keywords: [s.name, s.template],
      run: () => openUrl(s.url),
    })),
    ...links.map(l => ({
      id: `link-${l.id}`, section: t('Links'), label: l.name, icon: Link2, color: l.color, hint: l.url.replace(/^https?:\/\//, ''),
      run: () => openUrl(l.url),
    })),
    ...visibleTabs.map(({ id, label, Icon }) => ({
      id: `tab-${id}`, section: t('Go to'), label, icon: Icon, run: () => switchTab(id),
    })),
    { id: 'p-settings', section: t('Go to'), label: t('Settings'), icon: Settings,    run: openLeft },
    { id: 'p-agenda',   section: t('Go to'), label: t('Notes & agenda'), icon: NotebookPen, keywords: ['todo', 'calendar', 'events'], run: openRight },
    { id: 'p-chat',     section: t('Go to'), label: t('AI assistant'), icon: Brain,       keywords: ['chat', 'ollama'], run: () => { setOllamaOpen(true); setKanbanOpen(false) } },
    { id: 'p-board',    section: t('Go to'), label: t('Kanban board'), icon: LayoutGrid,  run: () => { setKanbanOpen(true); setOllamaOpen(false) } },
    ...enrichedMachines.flatMap(m => [
      ...(m.wol ? [{
        id: `wake-${m.id}`, section: t('Devices'), label: t('Wake {name}', { name: m.name }), icon: Power, color: m.accent, keywords: ['wol', 'wake on lan'],
        hint: services[`device_${m.id}`]?.online ? t('already up') : null,
        run: async () => {
          const res = await fetch(`/api/wol/${m.id}`, { method: 'POST' })
          showToast(res.ok ? t('Wake-on-LAN sent to {name}', { name: m.name }) : t('Couldn\'t wake {name}', { name: m.name }), !res.ok)
        },
      }] : []),
      { id: `term-${m.id}`, section: t('Devices'), label: t('Terminal on {name}', { name: m.name }), icon: Terminal, color: m.accent, keywords: ['ssh'], run: () => setTermDevice(m) },
    ]),
    ...enrichedMachines.flatMap(m => (dockerData[m.id] || []).flatMap(c => isRunning(c)
      ? [{ id: `restart-${m.id}-${c.name}`, section: t('Containers'), label: t('Restart {name}', { name: c.name }), hint: m.name, icon: RotateCw, keywords: ['docker'],
           run: () => confirm(t('Restart {name} on {device}?', { name: c.name, device: m.name })) && containerCommand(m, c.name, 'restart') }]
      : [{ id: `start-${m.id}-${c.name}`, section: t('Containers'), label: t('Start {name}', { name: c.name }), hint: m.name, icon: Power, keywords: ['docker'],
           run: () => containerCommand(m, c.name, 'start') }])),
    ...gamesWishlist.filter(g => g.title).map(g => ({
      id: `game-${g.appid}`, section: t('Games'), label: g.title, icon: Gamepad2, hint: g.onSale ? `-${g.discountPct}%` : g.price,
      run: () => { switchTab('games'); setOpenGame(g.appid) },
    })),
  ]

  const commandFallbacks = q => [
    { id: 'fb-media', section: t('Actions'), label: t('Search media for “{q}”', { q }), icon: Clapperboard, run: () => { switchTab('media'); setMediaQuery(q) } },
    { id: 'fb-note',  section: t('Actions'), label: t('Add note: “{q}”', { q }), icon: StickyNote, run: () => { addTodo(q); showToast(t('Note added')) } },
    { id: 'fb-ask',   section: t('Actions'), label: t('Ask the assistant: “{q}”', { q }), icon: Brain, run: () => { setOllamaOpen(true); setKanbanOpen(false); setChatPrefill(q) } },
  ]

  const skipSshPrompt = () => {
    if (sshPromptDevice) sshDismissedRef.current.add(sshPromptDevice.id)
    setSshPromptDevice(null)
  }

  // Toolbar title and one line of context for the current page
  const machinesUp = enrichedMachines.filter(m => services[`device_${m.id}`]?.online).length
  const queueTotal = radarrQueue.length + sonarrQueue.length + qbitQueue.length
  const onSale     = gamesWishlist.filter(g => g.onSale).length
  const SUBTITLES = {
    home:     totalCount ? (totalOnline === totalCount ? t('Everything is running')
                : [svcStatus.length - svcOnline ? tn(svcStatus.length - svcOnline, '{n} service down', '{n} services down') : null,
                   devDown ? tn(devDown, '{n} machine down', '{n} machines down') : null].filter(Boolean).join(' · ')) : null,
    servers:  enrichedMachines.length ? t('{n} of {total} online', { n: machinesUp, total: enrichedMachines.length }) : null,
    storage:  enrichedMachines.length ? tn(enrichedMachines.length, '{n} device', '{n} devices') : null,
    media:    [tn(nowPlaying.length, '{n} stream', '{n} streams'), queueTotal ? t('{n} downloading', { n: queueTotal }) : null].filter(Boolean).join(' · '),
    games:    gamesWishlist.length ? [t('{n} on your wishlist', { n: gamesWishlist.length }), onSale ? t('{n} on sale', { n: onSale }) : null].filter(Boolean).join(' · ') : null,
    news:     t('Releases and notifications'),
    services: svcStatus.length ? t('{n} of {total} up', { n: svcOnline, total: svcStatus.length }) : null,
  }
  const pageTitle = visibleTabs.find(t => t.id === currentTab)?.label ?? 'Burrow'

  const headerProps = {
    lastUpdated, onRefresh: fetchAll, online: totalOnline, total: totalCount,
    onLeftOpen: openLeft, onRightOpen: openRight, leftOpen, rightOpen, activeTodos,
    onOllamaOpen: () => { setOllamaOpen(o => !o); setKanbanOpen(false) }, ollamaOpen,
    onKanbanOpen: () => { setKanbanOpen(o => !o); setOllamaOpen(false) }, kanbanOpen,
    onCommand: () => setCmdkOpen(true),
  }

  return (
    <div className={`app${phone ? ' app-phone' : ' app-desktop'}`}>
      {!phone && (
        <Sidebar
          tabs={visibleTabs} current={currentTab} onTab={switchTab} badges={tabBadges}
          onAI={headerProps.onOllamaOpen} aiOpen={ollamaOpen}
          onBoard={headerProps.onKanbanOpen} boardOpen={kanbanOpen}
          onNotes={() => (rightOpen ? setRightOpen(false) : openRight())} notesOpen={rightOpen} activeTodos={activeTodos}
          onSettings={() => (leftOpen ? setLeftOpen(false) : openLeft())} settingsOpen={leftOpen}
          links={links} onLinksUpdate={fetchLinks}
          online={totalOnline} total={totalCount} servicesUp={svcOnline} servicesTotal={svcStatus.length}
          machinesUp={devStatus.length - devDown} machinesTotal={devStatus.length} queue={queueTotal} system={systemStats}
        />
      )}

      <div className="app-main">
      {phone ? (
        <div className="app-top">
          <Header {...headerProps} />
          {tabBar}
        </div>
      ) : (
        <Header {...headerProps} variant="toolbar" title={pageTitle} subtitle={SUBTITLES[currentTab]} />
      )}

      <main className="main-content">
        {currentTab === 'home' && (
          <HomeTab
            widgets={homeWidgets(remoteConfig?.layout)}
            render={{
              machines:   renderMachines,
              nowplaying: renderNowPlaying,
              downloads:  () => <QueuePanel radarr={radarrQueue} sonarr={sonarrQueue} qbit={qbitQueue} query="" />,
              requests:   () => <SeerrPanel query="" />,
              news:       () => <NewsPanel />,
              recent:     () => <RecentlyAdded plexUrl={plexUrl} />,
              ondeck:     () => <ContinueWatching plexUrl={plexUrl} />,
              watchstats: () => <WatchStats />,
            }}
            health={services}
            serviceList={serviceList}
            machines={enrichedMachines}
            events={[...events, ...releases]}
            games={gamesWishlist}
            onOpenGame={appid => { switchTab('games'); setOpenGame(appid) }}
          />
        )}

        {currentTab === 'servers' && renderMachines()}

        {currentTab === 'storage' && (
          <StorageTab machines={enrichedMachines} glances={glances} diskLabels={diskLabels} health={services} />
        )}

        {currentTab === 'media' && (
          <>
            <div className="tab-search-row tab-search-row-full">
              <div className="tab-search-wrap">
                <span className="tab-search-icon"><Search size={14} /></span>
                <input
                  className="tab-search"
                  value={mediaQuery}
                  onChange={e => setMediaQuery(e.target.value)}
                  placeholder={t('Search streams, downloads, requests…')}
                />
                {mediaQuery && (
                  <button className="tab-search-clear" onClick={() => setMediaQuery('')} title={t('Clear')}>✕</button>
                )}
              </div>
            </div>
            {/* Wide screens: live activity side by side, poster shelves full width, then requests and stats */}
            <div className="tab-pair">
              {renderNowPlaying()}
              <QueuePanel radarr={radarrQueue} sonarr={sonarrQueue} qbit={qbitQueue} query={mediaQuery} />
            </div>
            {!mediaQuery && <ContinueWatching plexUrl={plexUrl} />}
            {!mediaQuery && <RecentlyAdded plexUrl={plexUrl} />}
            <div className="tab-pair">
              <SeerrPanel query={mediaQuery} />
              {!mediaQuery && <WatchStats />}
            </div>
          </>
        )}

        {currentTab === 'games' && (
          <Suspense fallback={<div className="glass-card"><p className="panel-empty">{t('Loading…')}</p></div>}>
            <GamesPanel games={gamesWishlist} onUpdate={fetchGames} openAppid={openGame} onOpened={() => setOpenGame(null)} />
          </Suspense>
        )}

        {currentTab === 'news' && (
          <div className="tab-pair tab-pair-main">
            <NewsPanel />
            <GotifyPanel onCount={setGotifyCount} />
          </div>
        )}

        {currentTab === 'services' && (
          <ServicesTab services={services} serviceList={serviceList} machines={enrichedMachines} />
        )}
      </main>
      </div>

      {termDevice && (
        <Suspense fallback={null}>
          <TerminalModal device={termDevice} onClose={() => setTermDevice(null)} />
        </Suspense>
      )}

      {moreOpen && (
        <div className="more-backdrop" onClick={() => setMoreOpen(false)}>
          <div className="more-sheet" onClick={e => e.stopPropagation()}>
            <div className="more-grid">
              {moreTabs.map(({ id, label, Icon }) => (
                <button key={id} className={`more-item${currentTab === id ? ' active' : ''}`} onClick={() => { switchTab(id); setMoreOpen(false) }}>
                  <Icon size={18} /><span>{label}</span>
                  {tabBadges[id] > 0 && <span className="tab-badge">{tabBadges[id]}</span>}
                </button>
              ))}
            </div>
            <div className="more-grid more-shortcuts">
              <button className="more-item" onClick={() => { setMoreOpen(false); setCmdkOpen(true) }}><Search size={18} /><span>{t('Search')}</span></button>
              <button className="more-item" onClick={() => { setMoreOpen(false); openRight() }}><NotebookPen size={18} /><span>{t('Notes')}</span></button>
              <button className="more-item" onClick={() => { setMoreOpen(false); setKanbanOpen(true); setOllamaOpen(false) }}><LayoutGrid size={18} /><span>{t('Board')}</span></button>
              <button className="more-item" onClick={() => { setMoreOpen(false); openLeft() }}><Settings size={18} /><span>{t('Settings')}</span></button>
            </div>
          </div>
        </div>
      )}

      <LoginModal />

      {(extrasReady || cmdkOpen) && <Suspense fallback={null}><CommandPalette open={cmdkOpen} onClose={() => setCmdkOpen(false)} items={commandItems} fallbacks={commandFallbacks} /></Suspense>}
      {toast && <div className={`toast${toast.error ? ' toast-error' : ''}`}>{toast.text}</div>}

      <SshPasswordModal device={sshPromptDevice} onSubmit={submitSshPassword} onSkip={skipSshPrompt} />

      {phone && <BottomDock links={links} onLinksUpdate={fetchLinks} />}

      {(extrasReady || ollamaOpen || kanbanOpen || leftOpen || rightOpen) && <Suspense fallback={null}>
      <OllamaDrawer
        open={ollamaOpen}
        onClose={() => setOllamaOpen(false)}
        models={ollamaModels}
        running={ollamaActive}
        online={remoteConfig?.ai?.online}
        onDataChange={() => { fetchTodos(); fetchEvents(); fetchGames() }}
        prefill={chatPrefill}
        onPrefillConsumed={() => setChatPrefill(null)}
      />

      <KanbanBoard
        open={kanbanOpen}
        onClose={() => setKanbanOpen(false)}
      />

      <LeftPanel
        open={leftOpen}
        onClose={() => setLeftOpen(false)}
        onDeviceChange={fetchConfig}
        serviceStatus={services}
        pollMs={pollMs}
        onPollChange={ms => { setPollMs(ms); localStorage.setItem('poll-interval', ms) }}
      />

      <RightPanel
        open={rightOpen}
        onClose={() => setRightOpen(false)}
        todos={todos}
        events={[...events, ...releases]}
        onAddTodo={addTodo}
        onToggleTodo={toggleTodo}
        onDeleteTodo={deleteTodo}
        onAddEvent={addEvent}
        onDeleteEvent={deleteEvent}
        onEditEvent={editEvent}
        onEditEventOccurrence={editEventOccurrence}
        onImportEvents={importEvents}
      />
      </Suspense>}
    </div>
  )
}
