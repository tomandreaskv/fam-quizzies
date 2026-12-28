// Run by osascript on a Mac:
//   play <track id> <start second>
//   pause
//   guard <bundle id>, which gives that app the focus back if Spotify takes it in the next few seconds
// eslint-disable-next-line no-unused-vars
function run([action, value, startSeconds]) {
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
  const before = action === 'guard' ? value : frontApp()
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

  if (action === 'guard') {
    let times = 0
    for (let i = 0; i < 30; i++) {
      if (stayBehind()) times++
      delay(0.1)
    }
    return `Spotify was in front ${times} times after the song started, and is ${spotifyInFront() ? 'still' : 'not'} in front now`
  }
  const isPlaying = () => {
    try {
      return spotify.playerState() === 'playing'
    } catch (e) {
      if (e.errorNumber === NOT_ALLOWED) throw e
      return false // It has not finished starting.
    }
  }

  const isCurrent = (uri) => {
    try {
      return spotify.currentTrack.id() === uri
    } catch (e) {
      if (e.errorNumber === NOT_ALLOWED) throw e
      return false // Nothing has been played yet.
    }
  }
  const lengthSeconds = () => {
    const length = spotify.currentTrack.duration()
    return length > 10000 ? length / 1000 : length // Spotify's documentation says seconds, but it gives milliseconds.
  }
  // Moves to the start, and waits until Spotify is there. A track that has just started can ignore the first request.
  const goToStart = () => {
    const start = Number(startSeconds)
    if (start === 0 || start > lengthSeconds() - 5) return
    for (let i = 0; i < 20; i++) {
      const position = spotify.playerPosition()
      if (position >= start - 1 && position <= start + 5) return
      spotify.playerPosition = start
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
  if (spotify.running()) {
    if (isPlaying()) spotify.pause()
    if (isCurrent(uri)) {
      // The same song again, so Spotify has no reason to come to the front.
      spotify.playerPosition = Number(startSeconds)
      spotify.play()
      for (let i = 0; i < 20; i++) {
        delay(0.05)
        if (!isPlaying()) continue
        goToStart()
        return started()
      }
    }
  } else {
    shell('/usr/bin/open -g -j -b ' + bundleId)
  }

  // A Spotify that is still starting can ignore the first request.
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      spotify.playTrack(uri)
    } catch (e) {
      if (e.errorNumber === NOT_ALLOWED || attempt === 4) throw e
    }
    for (let i = 0; i < 60; i++) {
      stayBehind()
      delay(0.05)
      if (!isPlaying()) continue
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
