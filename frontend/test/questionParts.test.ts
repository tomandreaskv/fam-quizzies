import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { QuestionType } from '../src/api.ts'
import { questionParts } from '../src/questionParts.ts'

const parts = (text: string, type: QuestionType = 'WRITTEN') => {
  const { before, asked, after } = questionParts({ text, type })
  return [before, asked, after]
}

test('what is told first is kept apart from the question', () => {
  assert.deepEqual(parts('Når man damper pinnekjøtt på gamlemåten, legger man pinner i bunnen av gryta. Hvilket tre kommer pinnene tradisjonelt fra?'), [
    'Når man damper pinnekjøtt på gamlemåten, legger man pinner i bunnen av gryta.', 'Hvilket tre kommer pinnene tradisjonelt fra?', '',
  ])
  assert.deepEqual(parts('Denne låta vant Eurovision for Norge i 1995. Hvor mange ord blir sunget?')[1], 'Hvor mange ord blir sunget?')
  assert.deepEqual(parts('Han sa «Jeg kommer tilbake!» Hvem var det?'), ['Han sa «Jeg kommer tilbake!»', 'Hvem var det?', ''])
})

test('a question that is one sentence is left whole', () => {
  for (const text of [
    'Hva heter hovedstaden i Norge?',
    'Når man ser nordlys, hvilken farge er vanligst?',
    'Hvem skrev boka som J. R. R. Tolkien ble kjent for?',
    'Hvor mange innbyggere hadde byen St. Petersburg ca. 1900?',
    'Hvilken by feirer 17. Mai med størst barnetog?',
    'Hvilket dyr, f.eks. Elg, har gevir?',
    'Hva betyr uttrykket ... og hvor kommer det fra?',
  ]) assert.deepEqual(parts(text), ['', text, ''])
})

test('more than one question, or something told afterwards', () => {
  assert.deepEqual(parts('Bandet kom fra Trondheim. Hva het det? Og hvem sang?'), ['Bandet kom fra Trondheim.', 'Hva het det? Og hvem sang?', ''])
  assert.deepEqual(parts('Hvor høyt er Galdhøpiggen? Svar i meter.'), ['', 'Hvor høyt er Galdhøpiggen?', 'Svar i meter.'])
  assert.deepEqual(parts('Denne sangen kom i 1975. Nevn bandet.'), ['Denne sangen kom i 1975.', 'Nevn bandet.', ''])
})

test('in true or false the statement stands out', () => {
  assert.deepEqual(parts('Revehiet har flere utganger. Reven sover i det hele vinteren.', 'TRUE_FALSE'), ['Revehiet har flere utganger.', 'Reven sover i det hele vinteren.', ''])
  assert.deepEqual(parts('Reven er et hundedyr. Sant eller usant?', 'TRUE_FALSE'), ['', 'Reven er et hundedyr.', 'Sant eller usant?'])
})
