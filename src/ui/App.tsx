import { useEffect, useRef } from 'react'
import { useGavel } from '../state/store'
import { Scene } from '../three/Scene'
import { preloadRoles } from '../three/assets/Prop'
import { preloadCharacters } from '../three/assets/Character'
import { useManifestState } from '../three/assets/manifest'
import { Title } from './Title'
import { Hub } from './Hub'
import { Arena } from './Arena'
import { Results } from './Results'
import * as api from '../net/api'
import { installRemote, pullAccount, resumeRoom } from '../net/remote'

export function App() {
  const screen = useGavel((s) => s.screen)
  const match = useGavel((s) => s.match)
  const venue = useGavel((s) => s.venue)
  const avatar = useGavel((s) => s.profile.avatar)
  const notice = useGavel((s) => s.notice)
  const refreshStudy = useGavel((s) => s.refreshStudy)
  const { status, manifest } = useManifestState()
  const warmed = useRef(false)

  // Study Time accrues in real time, so the hub needs it rolled forward on a timer rather than
  // only at boot — otherwise a five-minute library session reads as zero.
  useEffect(() => {
    const timer = window.setInterval(refreshStudy, 4000)
    return () => window.clearInterval(timer)
  }, [refreshStudy])

  // A token from an earlier session means the desk is already signed in, so the port is installed and the
  // room this tab was sitting in is reclaimed before the player has to ask for it.
  useEffect(() => {
    if (!api.signedIn()) return
    installRemote()
    void pullAccount()
    void resumeRoom()
  }, [])

  useEffect(() => {
    if (status !== 'ready' || warmed.current) return
    warmed.current = true
    preloadRoles(manifest, venue.props)
    preloadCharacters(
      manifest.characters,
      manifest.characters.slice(0, 12).map((c) => c.id),
    )
  }, [status, manifest, venue.props])

  return (
    <div className="app">
      <div className="stage">
        <Scene state={screen === 'arena' ? match : null} venue={venue} avatar={avatar} />
      </div>
      <div className="grain" />
      <main className="layer">
        {screen === 'title' ? <Title /> : null}
        {screen === 'venues' || screen === 'library' || screen === 'briefcase' || screen === 'wardrobe' || screen === 'stats' ? <Hub /> : null}
        {screen === 'arena' ? <Arena /> : null}
        {screen === 'results' ? <Results /> : null}
      </main>
      {notice ? <p className="notice">{notice}</p> : null}
      {status === 'loading' ? <p className="bootline">reading the asset manifest…</p> : null}
    </div>
  )
}
