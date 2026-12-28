// Run by osascript on a Mac:
//   play <track id> <start second>
//   pause
//   guard <track id> <second it is at now> <bundle id>, which runs until the song stops. It moves the song back if Spotify
//     starts it over, and gives that app the focus back if Spotify takes it in the first few seconds. The app can be empty.
// eslint-disable-next-line no-unused-vars
function run([action, value, startSeconds, appInFront]) {
  ObjC.import('AppKit')
  const bundleId = 'com.spotify.client'
  const NOT_ALLOWED = -1743
  if ($.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier(bundleId).isNil()) throw new Error('NOT_INSTALLED')
  const spotify = Application(bundleId)

  if (action === 'pause') {
    if (spotify.running()) spotify.pause()
    return ''
  }

  const shell = (command) => {
    const me = Application.currentApplication()
    me.includeStandardAdditions = true
    me.doShellScript(command)
  }
  const frontApp = () => {
    const app = $.NSWorkspace.sharedWorkspace.frontmostApplication
    return app.isNil() ? '' : ObjC.unwrap(app.bundleIdentifier) || ''
  }
  // Asks Spotify itself, because macOS can give a short script an old answer about which app is in front.
  const spotifyInFront = () => {
    try {
      return spotify.frontmost()
    } catch (e) {
      return frontApp() === bundleId
    }
  }

  // The app the quizmaster clicked in, normally the browser with the quiz.
  const before = action === 'guard' ? appInFront : frontApp()
  const canReturn = before !== bundleId && /^[A-Za-z0-9.-]+$/.test(before)

  // Starting a track brings Spotify to the front, which would show the title on the TV and take the keyboard from the
  // quiz. Hiding it does not always give the focus back, so the app that had it is also asked to come forward.
  const stayBehind = () => {
    const apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundleId)
    if (apps.count > 0) apps.objectAtIndex(0).hide
    if (!spotifyInFront()) return false
    if (canReturn) shell('/usr/bin/open -b ' + before)
    return true
  }

  const isPlaying = () => {
    try {
      return spotify.playerState() === 'playing'
    } catch (e) {
      if (e.errorNumber === NOT_ALLOWED) throw e
      return false // It has not finished starting.
    }
  }

  const currentId = () => {
    try {
      return spotify.currentTrack.id()
    } catch (e) {
      if (e.errorNumber === NOT_ALLOWED) throw e
      return null // Nothing has been played yet.
    }
  }
  const lengthSeconds = () => {
    const length = spotify.currentTrack.duration()
    return length > 10000 ? length / 1000 : length // Spotify's documentation says seconds, but it gives milliseconds.
  }
  // Moves to the start, and waits until the song has played on from there for a while. While Spotify is still loading a
  // track, it can say that it has moved and then play from the beginning.
  const goToStart = () => {
    const start = Number(startSeconds)
    if (start === 0 || start > lengthSeconds() - 5) return
    let inPlace = 0
    for (let i = 0; i < 40 && inPlace < 5; i++) {
      const position = spotify.playerPosition()
      if (position >= start - 1 && position <= start + 5) {
        inPlace++
      } else {
        inPlace = 0
        spotify.playerPosition = start
      }
      stayBehind()
      delay(0.1)
    }
  }
  const started = () => {
    const track = spotify.currentTrack
    return JSON.stringify({
      playing: {
        artist: track.artist(),
        title: track.name(),
        positionSeconds: spotify.playerPosition(),
        lengthSeconds: lengthSeconds(),
      },
      appInFront: canReturn ? before : null,
    })
  }

  const uri = 'spotify:track:' + value

  if (action === 'guard') {
    // console.log goes to the output at once, so it is kept when the quiz stops this script.
    const from = Number(startSeconds)
    const began = Date.now()
    const seconds = () => (Date.now() - began) / 1000
    const length = lengthSeconds()
    let track = currentId()
    let focus = 0
    let restarts = 0
    let silent = 0
    while (from + seconds() < length - 3) {
      if (seconds() < 4 && stayBehind()) console.log(`Spotify came to the front, time ${++focus}, ${seconds().toFixed(1)} s in`)
      delay(seconds() < 4 ? 0.1 : 0.25)
      if (!isPlaying()) {
        if (++silent < 10) continue
        return 'The song has stopped'
      }
      silent = 0
      const id = currentId()
      if (id !== track && id !== uri) return `Spotify went on to ${id}`
      track = id
      const position = spotify.playerPosition()
      // Only the very beginning counts, so that the quizmaster can still move around in Spotify.
      if (position >= Math.min(from - 2, 5)) continue
      if (++restarts > 8) return 'Spotify keeps starting the song over'
      const back = from + seconds()
      spotify.playerPosition = back
      console.log(`The song was at ${position.toFixed(1)} s after ${seconds().toFixed(1)} s, and was moved back to ${back.toFixed(1)} s`)
    }
    return 'The song is nearly over'
  }
  if (spotify.running()) {
    if (isPlaying()) spotify.pause()
    if (currentId() === uri) {
      // The same song again, so Spotify has no reason to come to the front.
      spotify.playerPosition = Number(startSeconds)
      spotify.play()
      for (let i = 0; i < 60; i++) {
        delay(0.05)
        if (!isPlaying()) continue
        goToStart()
        return started()
      }
    }
  } else {
    shell('/usr/bin/open -g -j -b ' + bundleId)
  }

  // A Spotify that is still starting can ignore the first request. Asking again for a track that is loading starts it over.
  const earlier = spotify.running() ? currentId() : null
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      if (attempt > 0 && currentId() === uri) spotify.play()
      else spotify.playTrack(uri)
    } catch (e) {
      if (e.errorNumber === NOT_ALLOWED || attempt === 4) throw e
    }
    for (let i = 0; i < 60; i++) {
      stayBehind()
      delay(0.05)
      if (!isPlaying()) continue
      // Until the new track is in place, a move would be done in the old one. Spotify can use another id for the same song,
      // so this does not wait for ever.
      const id = currentId()
      if (id !== uri && id === earlier && i < 40) continue
      goToStart()
      for (let j = 0; j < 8; j++) {
        stayBehind()
        delay(0.05)
      }
      return started()
    }
  }
  throw new Error('NOT_PLAYING')
}
