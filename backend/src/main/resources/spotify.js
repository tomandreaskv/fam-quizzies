// Run by osascript on a Mac: play <track id> <start second>, or pause.
// eslint-disable-next-line no-unused-vars
function run([action, trackId, startSeconds]) {
  ObjC.import('AppKit')
  const bundleId = 'com.spotify.client'
  const NOT_ALLOWED = -1743
  if ($.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier(bundleId).isNil()) throw new Error('NOT_INSTALLED')
  const spotify = Application(bundleId)

  if (action === 'pause') {
    if (spotify.running()) spotify.pause()
    return ''
  }

  // Spotify comes to the front when a track starts, and would show the title on the TV.
  const hide = () => {
    const apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundleId)
    if (apps.count > 0) apps.objectAtIndex(0).hide
  }
  const isPlaying = () => {
    try {
      return spotify.playerState() === 'playing'
    } catch (e) {
      if (e.errorNumber === NOT_ALLOWED) throw e
      return false // It has not finished starting.
    }
  }

  if (spotify.running()) {
    if (isPlaying()) spotify.pause()
  } else {
    const me = Application.currentApplication()
    me.includeStandardAdditions = true
    me.doShellScript('/usr/bin/open -g -j -b ' + bundleId)
  }

  // A Spotify that is still starting can ignore the first request.
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      spotify.playTrack('spotify:track:' + trackId)
    } catch (e) {
      if (e.errorNumber === NOT_ALLOWED || attempt === 4) throw e
    }
    for (let i = 0; i < 60; i++) {
      hide()
      delay(0.05)
      if (!isPlaying()) continue
      if (Number(startSeconds) > 0) spotify.playerPosition = Number(startSeconds)
      for (let j = 0; j < 8; j++) {
        hide()
        delay(0.05)
      }
      const track = spotify.currentTrack
      return JSON.stringify({ artist: track.artist(), title: track.name() })
    }
  }
  throw new Error('NOT_PLAYING')
}
