import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'

const date = '2099-11-27'
const patient = { id: 101, nome: 'Paciente de demonstração', bairro: 'Centro', cidade: 'Salvador', endereco: 'Rua de Teste, 100', segmento: 'Idoso', escala_id: 1 }
const visits = [
  { VisitaId: 1, CodCli: 101, NomePaciente: patient.nome, Bairro: 'Centro', Cidade: 'Salvador', Endereco: patient.endereco, DataHora: `${date}T09:00:00-03:00`, Status: 'CONFIRMADA', Enfermeira: 'Equipe de teste', EnfermeiraCodUsu: 7 },
  { VisitaId: 2, CodCli: 102, NomePaciente: 'Segunda visita de teste', Bairro: 'Barra', Cidade: 'Salvador', Endereco: 'Rua de Teste, 200', DataHora: `${date}T14:00:00-03:00`, Status: 'PENDENTE', Enfermeira: 'Equipe de teste', EnfermeiraCodUsu: 7 },
]

async function mockApi(page: Page, admin = false) {
  const mutations: string[] = []
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url()), path = url.pathname
    if (route.request().method() !== 'GET') mutations.push(`${route.request().method()} ${path}`)
    let result: unknown = {}
    if (path.endsWith('/auth/session')) result = { user: { id: 7, nome: 'Equipe de teste', perfil: admin ? '3' : '2' } }
    else if (path === '/api/pacientes') result = { data: [patient] }
    else if (path.endsWith('/visitas')) result = { visitas: visits, enfermeiras: [{ id: 7, nome: 'Equipe de teste' }] }
    else if (path.endsWith('/notificacoes')) result = { notificacoes: [{ id: 'draft-1', visitId: 1, patientId: 101, patientName: patient.nome, nurseName: 'Equipe de teste', dataHora: `${date}T09:00:00-03:00`, date, type: 'draft', title: 'Concluir evolução', detail: 'Rascunho aguardando revisão.' }] }
    else if (path.endsWith('/evolucoes')) result = { evolucoes: [] }
    else if (path.endsWith('/rascunho')) result = { dados: null }
    else if (path.endsWith('/plano')) result = { plano: null, versoes: [] }
    else if (path.endsWith('/intercorrencias')) result = { intercorrencias: [] }
    else if (path.endsWith('/auditoria')) result = { registros: [] }
    else if (path.endsWith('/relatorios')) result = { visitas: visits, enfermeiras: [{ id: 7, nome: 'Equipe de teste' }], aderencia: [], alertasSatisfacao: [], resumo: { total: 2, realizadas: 0, pendentes: 1, comSatisfacao: 0, mediasSatisfacao: {} } }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(result) })
  })
  return mutations
}

async function noOverflow(page: Page) {
  const content = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(content).toBeLessThanOrEqual(page.viewportSize()!.width)
}

test('agenda, calendar, route and navigation history remain usable', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const mutations = await mockApi(page)
  await page.goto(`/?tela=agenda&data=${date}`)
  await expect(page.getByRole('heading', { name: 'Seu dia de cuidado.' })).toBeVisible()
  await expect(page.getByRole('button', { name: patient.nome, exact: true })).toBeVisible()
  await page.getByLabel('Filtrar agenda por bairro').selectOption('Centro')
  await expect(page.getByRole('button', { name: 'Segunda visita de teste', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Limpar filtros', exact: true }).click()
  await page.getByRole('button', { name: 'Calendário', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Calendário de visitas' })).toBeVisible()
  await noOverflow(page)
  await page.getByRole('button', { name: 'Percurso', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Percurso do dia' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Navegar até a visita' })).toHaveCount(2)
  await noOverflow(page)
  fs.mkdirSync('.artifacts/ui', { recursive: true })
  await page.screenshot({ path: `.artifacts/ui/${info.project.name}-percurso.png`, fullPage: true })
  await page.getByRole('button', { name: 'Meu dia', exact: true }).last().click()
  await page.getByRole('button', { name: patient.nome, exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Nova evolução' })).toBeVisible()
  await expect(page).toHaveURL(/paciente=101/)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Seu dia de cuidado.' })).toBeVisible()
  await page.goForward()
  await expect(page.getByRole('heading', { name: 'Nova evolução' })).toBeVisible()
  expect(mutations.filter(value => !value.includes('/rascunho'))).toEqual([])
  expect(errors).toEqual([])
})

test('clinical context and input survive history consultation and changing work areas', async ({ page }, info) => {
  await mockApi(page)
  await page.goto('/?paciente=101')
  await expect(page.getByRole('heading', { name: 'Nova evolução' })).toBeVisible()
  await page.getByPlaceholder('Ex.: 120/80').fill('120/80')
  await page.getByRole('button', { name: 'Histórico', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Histórico clínico' })).toBeVisible()
  await page.getByRole('button', { name: 'Atendimento', exact: true }).click()
  await expect(page.getByPlaceholder('Ex.: 120/80')).toHaveValue('120/80')
  await page.getByRole('button', { name: 'Pendências', exact: false }).first().click()
  await expect(page.getByRole('heading', { name: 'Pendências', exact: true })).toBeVisible()
  await page.getByLabel('Buscar pendências').fill('não existe')
  await expect(page.getByRole('heading', { name: 'Nenhum resultado neste filtro' })).toBeVisible()
  await page.getByRole('button', { name: 'Pacientes', exact: true }).click()
  await expect(page.getByPlaceholder('Ex.: 120/80')).toHaveValue('120/80')
  await noOverflow(page)
  await page.screenshot({ path: `.artifacts/ui/${info.project.name}-atendimento.png`, fullPage: true })
})

test('rescheduling requires review and keeps keyboard focus in the drawer', async ({ page }) => {
  const mutations = await mockApi(page)
  await page.goto(`/?tela=agenda&data=${date}`)
  await page.getByRole('button', { name: 'Remarcar', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Remarcar visita' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Revisar agendamento' }).focus()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Fechar', exact: true })).toBeFocused()
  await dialog.getByRole('button', { name: 'Revisar agendamento' }).click()
  await expect(dialog.getByRole('heading', { name: 'Confira antes de confirmar' })).toBeVisible()
  expect(mutations).toEqual([])
  await dialog.getByRole('button', { name: 'Confirmar novo horário' }).click()
  await expect(dialog).toBeHidden()
  expect(mutations).toContain('PATCH /api/atendimento-clinico/visitas/1')
})

test('login and operations render without horizontal overflow', async ({ page }, info) => {
  await page.route('**/api/**', route => route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Bem-vinda de volta' })).toBeVisible()
  await noOverflow(page)
  await page.screenshot({ path: `.artifacts/ui/${info.project.name}-login.png`, fullPage: true })
})

test('administration, reports and incident history preserve their access and layouts', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await mockApi(page, true)
  await page.goto(`/?tela=agenda&data=${date}`)
  await page.getByLabel('Filtrar agenda por profissional').selectOption('7')
  await expect(page.getByRole('button', { name: patient.nome, exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Relatórios', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Relatórios clínicos' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Visitas encontradas' })).toBeVisible()
  await noOverflow(page)
  await page.screenshot({ path: `.artifacts/ui/${info.project.name}-relatorios.png`, fullPage: true })
  await page.getByRole('button', { name: /Satisfação/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Satisfação do contratante' })).toBeVisible()
  await noOverflow(page)
  await page.getByRole('button', { name: 'Intercorrências', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Histórico de intercorrências' })).toBeVisible()
  await noOverflow(page)
  await page.screenshot({ path: `.artifacts/ui/${info.project.name}-intercorrencias.png`, fullPage: true })
  expect(errors).toEqual([])
})

test('clinical review preserves the visit link and sends only the confirmed record', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Contract assertion runs once; layout is covered in every viewport.')
  await mockApi(page)
  const writes: Record<string, unknown>[] = []
  await page.route('**/api/atendimento-clinico/pacientes/101/evolucoes', async route => {
    if (route.request().method() === 'POST') writes.push(route.request().postDataJSON())
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ evolucoes: [] }) })
  })
  await page.goto('/?paciente=101&visita=1')
  await page.getByPlaceholder('Ex.: 120/80').fill('120/80')
  await page.getByRole('tab', { name: /Satisfação/ }).click()
  await page.getByRole('button', { name: 'Revisar evolução', exact: true }).click()
  await expect(page.getByRole('heading', { name: `Confira o registro de ${patient.nome}` })).toBeVisible()
  expect(writes).toHaveLength(0)
  await page.getByRole('button', { name: 'Confirmar e salvar evolução', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Resumo para compartilhar' })).toBeVisible()
  expect(writes).toHaveLength(1)
  expect(writes[0]).toMatchObject({ pa: '120/80', visitaId: 1 })
})

test('cancel confirmation keeps the visit until explicitly confirmed', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Mutation contract assertion runs once.')
  const mutations = await mockApi(page)
  await page.goto(`/?tela=agenda&data=${date}`)
  await page.getByRole('button', { name: 'Cancelar visita de Segunda visita de teste' }).click()
  await expect(page.getByRole('dialog', { name: 'Cancelar esta visita?' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Cancelar esta visita?' })).toBeHidden()
  expect(mutations).toEqual([])
  await page.getByRole('button', { name: 'Cancelar visita de Segunda visita de teste' }).click()
  await page.getByRole('button', { name: 'Confirmar cancelamento', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Cancelar esta visita?' })).toBeHidden()
  expect(mutations).toContain('PATCH /api/atendimento-clinico/visitas/2')
})
