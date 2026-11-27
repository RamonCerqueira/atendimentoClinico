// Render regression checks with synthetic visits; no database or network access.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Module = require('node:module')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const filename = path.resolve(__dirname, '../src/app/day-journey.tsx')
const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
}).outputText
const componentModule = new Module(filename, module)
componentModule.filename = filename
componentModule.paths = Module._nodeModulePaths(path.dirname(filename))
componentModule._compile(compiled, filename)
const DayJourney = componentModule.exports.default
const savedKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY
delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY
const visit = (id, name, hour, status = 'CONFIRMADA', address = 'Rua A, 10') => ({
  VisitaId: id, NomePaciente: name, DataHora: `2026-11-27T${hour}:00-03:00`, Status: status,
  Endereco: address, Cidade: 'Salvador', Bairro: 'Centro',
})
const render = (visits, extra = {}) => renderToStaticMarkup(React.createElement(DayJourney, {
  visits, date: '2026-11-27', loading: false, error: '', ...extra,
}))
try {
  const visits = [visit(1, 'Segunda parada', '11:00'), visit(2, 'Primeira parada', '09:00'),
    visit(3, 'Realizada oculta', '08:00', 'REALIZADA'), visit(4, 'Cancelada oculta', '12:00', 'CANCELADA')]
  const before = JSON.stringify(visits)
  const html = render(visits)
  assert.ok(html.indexOf('Primeira parada') < html.indexOf('Segunda parada'))
  assert.ok(!html.includes('Realizada oculta') && !html.includes('Cancelada oculta'))
  assert.equal(JSON.stringify(visits), before, 'Rendering must not reorder the source agenda')
  assert.ok(html.includes('dir_action=navigate') && html.includes('destination=Rua+A%2C+10'))
  assert.ok(!html.includes('<iframe'), 'Maps must not load automatically')
  const incomplete = render([visit(5, 'Endereço incompleto', '10:00', 'PENDENTE', '')])
  assert.ok(incomplete.includes('Confira o endereço'))
  assert.ok(!incomplete.includes('maps/dir/'))
  assert.ok(render([]).includes('Nenhuma visita pendente'))
  assert.ok(!render(visits, { loading: true }).includes('Primeira parada'))
  assert.ok(!render(visits, { error: 'Falha de rede' }).includes('Primeira parada'))
  process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY = 'synthetic-test-key'
  assert.ok(render(visits).includes('Carregar mapa do percurso'))
  const many = Array.from({ length: 23 }, (_, index) => visit(index, `Parada ${index}`, '10:00'))
  assert.ok(render(many).includes('excede o limite'))
  assert.ok(render(many).includes('Parada 22'), 'All stops must remain listed')
  console.log('DayJourney: ordering, immutability, statuses, addresses, navigation, loading/error and map limits passed.')
} finally {
  if (savedKey === undefined) delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY
  else process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY = savedKey
}
