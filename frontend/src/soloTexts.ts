import type { Language } from './api'
import type { Texts } from './texts'

type BoardTexts = Pick<Texts['board'], 'drawHelp' | 'draw' | 'whoWasRight' | 'betHelp'>
type HintTexts = Pick<Texts['wheelHint'], 'who' | 'ready' | 'choose' | 'dare'>
type SoloTexts = { board: BoardTexts; wheelHint: HintTexts } & Pick<
  Texts,
  | 'givePoints' | 'whoWasClosest' | 'markOrWrite' | 'changeTeams' | 'writeGuesses' | 'scoringHelp' | 'team' | 'betHelp'
  | 'sheetKindHelp' | 'wholeAtEnd' | 'wholeCopiesHelp' | 'copies' | 'copiesHelp' | 'sheetName' | 'collectHelp' | 'collectAllHelp'
  | 'wheelField' | 'dareExamples' | 'wheelIntro' | 'whoSpins' | 'drawTeam' | 'landedOn' | 'landedText' | 'dareRules' | 'nothingHappens'
>

/** The texts that speak of teams, as they are when everyone plays alone. */
export const SOLO_TEXTS: Record<Language, SoloTexts> = {
  nb: {
    givePoints: 'Hvem svarte riktig? Trykk på navnet.',
    whoWasClosest: 'Skriv tallene fra arkene, eller trykk på den som var nærmest.',
    markOrWrite: 'Skriv summen fra arket. Du kan også gå tilbake og trykke på dem som svarte riktig, så teller quizen for deg.',
    changeTeams: 'Endre spillere',
    writeGuesses: 'Skriv hva hver spiller gjetter',
    scoringHelp: {
      SHEETS: 'Én kategori om gangen. Alle skriver svarene på hvert sitt ark, og fasiten kommer når arkene er levert. Da trykker du på dem som hadde rett, eller legger inn én sum per spiller.',
      SHEETS_AT_END: 'Først alle spørsmålene i alle kategoriene. Så leverer alle arkene sine, og fasiten og poengene kommer for én kategori om gangen.',
      LIVE: 'Svaret kommer med en gang, og du trykker på dem som hadde rett.',
    },
    sheetKindHelp: {
      CATEGORY: 'Hver spiller får ett ark for hver kategori, og leverer alle på slutten.',
      WHOLE: 'Hver spiller får ett ark for hele quizen, delt opp etter kategori, og leverer det på slutten.',
    },
    wholeAtEnd: 'Hver spiller får ett ark for hver kategori. Vil du ha ett samlet ark, må svarene komme helt på slutten. Det velger du under «Når kommer svarene?» i quizen.',
    wholeCopiesHelp: (pages, players) =>
      pages === 1 ? `Hver spiller får én side. Til ${players} spillere blir det ${players} sider.` : `Hver spiller får ${pages} sider. Til ${players} spillere blir det ${pages * players} sider. Skriv ut på én side av papiret, og stift sidene sammen.`,
    copies: 'Hvor mange spillere er dere?',
    copiesHelp: (sheets, players) =>
      `${sheets} ark til hver av ${players} spillere gir ${sheets * players} svarark. Er arkene korte, får flere plass på hver side, og du klipper dem fra hverandre.`,
    sheetName: 'Navn:',
    collectHelp: (category) => `${category} er ferdig. Skriv navnet ditt på arket, og lever det. Så kommer svarene.`,
    collectAllHelp: 'Alle kategoriene er ferdige. Sjekk at navnet ditt står på alt du har skrevet på, og lever det. Så kommer svarene.',
    team: 'Spiller',
    betHelp: 'Skriv i hemmelighet hvor mange poeng du satser.',
    wheelField: { PLUS_TWO: 'Få 2 poeng', STEAL_ONE: 'Stjel 1 poeng fra en annen', SWAP: 'Bytt alle poengene med en annen', MINUS_ONE: 'Mist 1 poeng', DARE: 'Gjør et oppdrag og få 2 poeng' },
    dareExamples: [
      'Syng første vers av en sang alle kjenner',
      'Stå på ett bein i 30 sekunder',
      'Si «ibsens ripsbusker og andre buskvekster» tre ganger uten feil',
      'Nevn ti norske byer på 20 sekunder',
      'Få en av de andre til å le innen ett minutt',
      'Mim en film, så en av de andre gjetter den innen ett minutt',
      'Vis en dans, og få med minst én til',
      'Hold en nyttårstale på 30 sekunder uten å si «eh»',
    ],
    wheelIntro: 'Den som ligger sist, får snurre hjulet én gang. Dette kan skje:',
    whoSpins: (everyone) => (everyone ? 'Alle står likt. Hvem får snurre?' : 'Disse deler sisteplassen. Hvem får snurre?'),
    drawTeam: 'Trekk en spiller',
    landedOn: (field, name) =>
      ({ PLUS_TWO: `${name} får 2 poeng!`, STEAL_ONE: `${name} får stjele 1 poeng fra en annen!`, SWAP: `${name} får bytte poeng med en annen!`, MINUS_ONE: `Au! ${name} mister 1 poeng.` })[field],
    landedText: (field, name) =>
      ({ PLUS_TWO: '', STEAL_ONE: `${name} bestemmer hvem som mister poenget.`, SWAP: `${name} bestemmer hvem. De to bytter hele poengsummen.`, MINUS_ONE: '' })[field],
    dareRules: (name) => `${name} må gjøre dette. De andre dømmer med tommelen opp eller ned. Det gir 2 poeng å klare det.`,
    nothingHappens: (field, name) =>
      field === 'STEAL_ONE' ? 'Ingen andre har poeng å stjele. Ingenting skjer.' : `${name} har ingen poeng å miste. Ingenting skjer.`,
    wheelHint: {
      who: 'Trekk en spiller, eller velg selv.',
      ready: 'Trykk «Snurr hjulet!» når spilleren er klar.',
      choose: (name) => `Spør ${name} hvem det skal være, og trykk på navnet.`,
      dare: 'La spilleren gjøre oppdraget, og trykk på hvordan det gikk.',
    },
    board: {
      drawHelp: 'Trekk en spiller, eller trykk på den som skal begynne.',
      draw: 'Trekk en spiller',
      whoWasRight: 'Trykk på den første som hadde rett',
      betHelp: (name) => `${name} satser poeng før spørsmålet kommer. Rett svar gir poengene, og feil svar tar dem bort. Ingen går under null.`,
    },
  },
  en: {
    givePoints: 'Who was right? Press the name.',
    whoWasClosest: 'Write the numbers from the sheets, or press the closest player.',
    markOrWrite: 'Write the total from the sheet. You can also go back and press the players who were right, and the quiz counts for you.',
    changeTeams: 'Change players',
    writeGuesses: 'Write what each player guesses',
    scoringHelp: {
      SHEETS: 'One category at a time. Everyone writes on their own sheet, and the answers come when the sheets are handed in. Then you press the players who were right, or enter one total per player.',
      SHEETS_AT_END: 'First all the questions in every category. Then everyone hands in their sheets, and the answers and points come one category at a time.',
      LIVE: 'The answer comes at once, and you press the ones who were right.',
    },
    sheetKindHelp: {
      CATEGORY: 'Each player gets one sheet for each category, and hands them all in at the end.',
      WHOLE: 'Each player gets one sheet for the whole quiz, divided by category, and hands it in at the end.',
    },
    wholeAtEnd: 'Each player gets one sheet for each category. For one sheet for everything, the answers must come at the very end. You choose that under "When do the answers come?" in the quiz.',
    wholeCopiesHelp: (pages, players) =>
      pages === 1 ? `Each player gets one page. ${players} players need ${players} pages.` : `Each player gets ${pages} pages. ${players} players need ${pages * players} pages. Print on one side of the paper, and staple the pages together.`,
    copies: 'How many players are there?',
    copiesHelp: (sheets, players) =>
      `${sheets} sheets for each of ${players} players make ${sheets * players} answer sheets. Short sheets share a page, and you cut them apart.`,
    sheetName: 'Name:',
    collectHelp: (category) => `${category} is done. Write your name on the sheet, and hand it in. Then come the answers.`,
    collectAllHelp: 'Every category is done. Check that your name is on everything you wrote on, and hand it in. Then come the answers.',
    team: 'Player',
    betHelp: 'Write in secret how many points you bet.',
    wheelField: { PLUS_TWO: 'Get 2 points', STEAL_ONE: 'Steal 1 point from someone', SWAP: 'Swap all points with someone', MINUS_ONE: 'Lose 1 point', DARE: 'Do a dare and get 2 points' },
    dareExamples: [
      'Sing the first verse of a song everyone knows',
      'Stand on one leg for 30 seconds',
      'Say "she sells seashells by the seashore" three times without a mistake',
      'Name ten countries in 20 seconds',
      'Make one of the others laugh within a minute',
      'Mime a film, so one of the others guesses it within a minute',
      'Show a dance, and get at least one more to join',
      'Give a 30-second speech without saying "um"',
    ],
    wheelIntro: 'The player in last place spins the wheel once. This can happen:',
    whoSpins: (everyone) => (everyone ? 'Everyone is level. Who spins?' : 'These share the last place. Who spins?'),
    drawTeam: 'Draw a player',
    landedOn: (field, name) =>
      ({ PLUS_TWO: `${name} gets 2 points!`, STEAL_ONE: `${name} gets to steal 1 point from someone!`, SWAP: `${name} gets to swap points with someone!`, MINUS_ONE: `Ouch! ${name} loses 1 point.` })[field],
    landedText: (field, name) =>
      ({ PLUS_TWO: '', STEAL_ONE: `${name} decides who loses the point.`, SWAP: `${name} decides who. The two swap their whole totals.`, MINUS_ONE: '' })[field],
    dareRules: (name) => `${name} has to do this. The others judge with thumbs up or down. Making it gives 2 points.`,
    nothingHappens: (field, name) =>
      field === 'STEAL_ONE' ? 'Nobody else has a point to steal. Nothing happens.' : `${name} has no points to lose. Nothing happens.`,
    wheelHint: {
      who: 'Draw a player, or choose one yourself.',
      ready: 'Press "Spin the wheel!" when the player is ready.',
      choose: (name) => `Ask ${name} who it should be, and press the name.`,
      dare: 'Let the player do the dare, and press how it went.',
    },
    board: {
      drawHelp: 'Draw a player, or press the one who goes first.',
      draw: 'Draw a player',
      whoWasRight: 'Press the first player who was right',
      betHelp: (name) => `${name} bets points before the question comes. A right answer wins them, and a wrong one loses them. Nobody goes below zero.`,
    },
  },
}
