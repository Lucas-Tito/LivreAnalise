import { createRequire } from 'module'
import JSZip from 'jszip'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { decodeVariableDescription, encodeVariableDescription, variableFromSetName } from '../src/main/qdpx/classification'
import { parseQde } from '../src/main/qdpx/xml'

const require = createRequire(import.meta.url)
let nativeOk = true
try {
  // require sozinho não basta: o dlopen é lazy e só falha no new Database.
  const Database = require('better-sqlite3')
  new Database(':memory:').close()
} catch {
  nativeOk = false
}

describe('características no .qdpx (sem banco)', () => {
  it('a lista leva as opções numa última linha da Descrição e volta igual', () => {
    const texto = encodeVariableDescription({ type: 'list', options: ['Feminino', 'Masculino'], description: 'Como se declara' })
    expect(texto).toBe('Como se declara\n\nOpções da lista: Feminino | Masculino')
    expect(decodeVariableDescription(texto)).toEqual({ description: 'Como se declara', options: ['Feminino', 'Masculino'] })
    expect(decodeVariableDescription('Só descrição')).toEqual({ description: 'Só descrição', options: null })
    expect(encodeVariableDescription({ type: 'text', options: [], description: null })).toBeNull()
  })

  it('reconhece o grupo de documentos do ATLAS.ti como variável', () => {
    expect(variableFromSetName('gender: male')).toEqual({ name: 'gender', value: 'male' })
    expect(variableFromSetName('Gênero::Feminino')).toEqual({ name: 'Gênero', value: 'Feminino' })
    expect(variableFromSetName('Text files')).toBeNull()
    expect(variableFromSetName('10:30')).toBeNull()
  })

  it('lê Variables, VariableValue na fonte, Cases e grupos de documentos', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<Project xmlns="urn:QDA-XML:project:1.0" name="P">
  <Variables>
    <Variable guid="v1" name="Idade" typeOfVariable="Integer"/>
    <Variable guid="v2" name="Casado" typeOfVariable="Boolean"/>
  </Variables>
  <Cases>
    <Case guid="c1" name="Ana">
      <VariableValue><VariableRef targetGUID="v2"/><BooleanValue>true</BooleanValue></VariableValue>
      <SourceRef targetGUID="d1"/>
    </Case>
  </Cases>
  <Sources>
    <TextSource guid="d1" name="Doc"><PlainTextContent>oi</PlainTextContent>
      <VariableValue><VariableRef targetGUID="v1"/><IntegerValue>34</IntegerValue></VariableValue>
    </TextSource>
  </Sources>
  <Sets>
    <Set guid="s1" name="gender: female"><MemberSource targetGUID="d1"/></Set>
    <Set guid="s2" name="Grupo de códigos"><MemberCode targetGUID="x"/></Set>
  </Sets>
</Project>`
    const { project, skipped } = parseQde(xml)
    expect(skipped).toEqual([])
    expect(project.variables?.map((v) => [v.name, v.type])).toEqual([
      ['Idade', 'Integer'],
      ['Casado', 'Boolean']
    ])
    expect(project.documents[0].variableValues).toEqual([{ variableGuid: 'v1', value: '34' }])
    expect(project.cases?.[0]).toMatchObject({ sourceGuids: ['d1'], variableValues: [{ variableGuid: 'v2', value: 'true' }] })
    // o grupo de documentos não vira grupo de códigos
    expect(project.groups.map((g) => g.name)).toEqual(['Grupo de códigos'])
    expect(project.documentSets?.map((s) => [s.name, s.memberSourceGuids])).toEqual([['gender: female', ['d1']]])
  })
})

describe.skipIf(!nativeOk)('características e pastas: ida e volta pelo .qdpx', () => {
  let db: typeof import('../src/main/db')
  let repos: typeof import('../src/main/db/repositories')
  let cls: typeof import('../src/main/db/classification')
  let exportMod: typeof import('../src/main/qdpx/export')
  let importMod: typeof import('../src/main/qdpx/import')
  let serialize: typeof import('../src/main/qdpx/serialize')

  beforeEach(async () => {
    db = await import('../src/main/db')
    repos = await import('../src/main/db/repositories')
    cls = await import('../src/main/db/classification')
    exportMod = await import('../src/main/qdpx/export')
    importMod = await import('../src/main/qdpx/import')
    serialize = await import('../src/main/qdpx/serialize')
    db.openDatabase(':memory:')
  })

  afterEach(() => {
    db.closeDatabase()
  })

  // Tudo o que importa comparar, por nome, sem ids.
  function retrato(): unknown {
    const atributos = cls.listAttributes()
    const nomeDoAtributo = new Map(atributos.map((a) => [a.id, a.name]))
    const pastas = cls.listFolders()
    const nomeDaPasta = new Map(pastas.map((p) => [p.id, p.name]))
    const docs = repos.listDocuments()
    return {
      atributos: atributos.map((a) => ({ name: a.name, type: a.type, options: a.options, description: a.description })),
      pastas: pastas
        .map((p) => [p.name, p.parentId != null ? nomeDaPasta.get(p.parentId) : null])
        .sort(),
      documentos: docs.map((d) => ({
        name: d.name,
        pasta: d.folderId != null ? nomeDaPasta.get(d.folderId) : null,
        valores: Object.fromEntries(
          cls
            .listAttributeValues()
            .filter((v) => v.documentId === d.id)
            .map((v) => [nomeDoAtributo.get(v.attributeId), v.value])
        )
      }))
    }
  }

  it('exporta e importa os quatro tipos de característica e as pastas aninhadas', async () => {
    const a = repos.createDocument({ name: 'Ana', plainText: 'fala da Ana', originalFormat: 'txt' }).id
    const b = repos.createDocument({ name: 'Bruno', plainText: 'fala do Bruno', originalFormat: 'txt' }).id
    const c = repos.createDocument({ name: 'Carla', plainText: 'fala da Carla', originalFormat: 'txt' }).id
    const genero = cls.createAttribute({ name: 'Gênero', type: 'list', options: ['Feminino', 'Masculino', 'Outro'], description: 'Como se declara' })
    const idade = cls.createAttribute({ name: 'Idade', type: 'number' })
    const peso = cls.createAttribute({ name: 'Renda', type: 'number' })
    const data = cls.createAttribute({ name: 'Data da entrevista', type: 'date' })
    const cidade = cls.createAttribute({ name: 'Cidade', type: 'text' })
    cls.setDocumentAttributeValues(a, [
      { attributeId: genero.id, value: 'Feminino' },
      { attributeId: idade.id, value: '34' },
      { attributeId: peso.id, value: '1500,5' },
      { attributeId: data.id, value: '2024-03-01' },
      { attributeId: cidade.id, value: 'Fortaleza: centro' }
    ])
    cls.setDocumentAttributeValues(b, [{ attributeId: genero.id, value: 'Masculino' }])
    const entrevistas = cls.createFolder({ name: 'Entrevistas' })
    const de2024 = cls.createFolder({ name: '2024', parentId: entrevistas.id })
    cls.createFolder({ name: 'Vazia' })
    cls.moveDocumentsToFolder([a], de2024.id)
    cls.moveDocumentsToFolder([b], entrevistas.id)
    void c

    const antes = retrato()
    const { project } = exportMod.buildProjectFromDb('Projeto')
    const buffer = await serialize.serializeQdpx(project)

    // o XML segue o REFI-QDA: Variables antes de Sources, valor dentro da fonte
    const xml = await (await JSZip.loadAsync(buffer)).file('project.qde')!.async('string')
    expect(xml.indexOf('<Variables>')).toBeGreaterThan(-1)
    expect(xml.indexOf('<Variables>')).toBeLessThan(xml.indexOf('<Sources>'))
    expect(xml).toContain('typeOfVariable="Integer"')
    expect(xml).toContain('typeOfVariable="Float"')
    expect(xml).toContain('<DateValue>2024-03-01</DateValue>')
    expect(xml).toContain('<MemberSource')

    db.openDatabase(':memory:')
    const parsed = await serialize.deserializeQdpx(buffer)
    const report = importMod.importProjectIntoDb(parsed)
    expect(report.skipped).toEqual([])
    expect(report.attributes).toBe(5)
    expect(report.groups).toBe(0)

    expect(retrato()).toEqual(antes)
  })

  it('importa a variável que o ATLAS.ti grava como grupo de documentos', async () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<Project xmlns="urn:QDA-XML:project:1.0" name="ATLAS">
  <Variables>
    <Variable guid="v1" name="Casado" typeOfVariable="Boolean"/>
  </Variables>
  <Cases>
    <Case guid="c1" name="Ana">
      <VariableValue><VariableRef targetGUID="v1"/><BooleanValue>true</BooleanValue></VariableValue>
      <SourceRef targetGUID="d1"/>
    </Case>
    <Case guid="c2" name="Sem fonte"/>
  </Cases>
  <Sources>
    <TextSource guid="d1" name="Ana"><PlainTextContent>oi</PlainTextContent></TextSource>
    <TextSource guid="d2" name="Bia"><PlainTextContent>olá</PlainTextContent></TextSource>
  </Sources>
  <Sets>
    <Set guid="s1" name="gender: female"><MemberSource targetGUID="d1"/><MemberSource targetGUID="d2"/></Set>
    <Set guid="s2" name="age: 67"><MemberSource targetGUID="d2"/></Set>
    <Set guid="s3" name="Text files"><MemberSource targetGUID="d1"/></Set>
  </Sets>
</Project>`
    const report = importMod.importProjectIntoDb(parseQde(xml))
    expect(report.skipped).toEqual(['Caso sem documento (não importado)', 'Grupo de documentos "Text files" (não importado)'])
    expect(cls.listAttributes().map((a) => [a.name, a.type, a.options])).toEqual([
      ['Casado', 'list', ['Sim', 'Não']],
      ['gender', 'list', ['female']],
      ['age', 'list', ['67']]
    ])
    const docs = repos.listDocuments()
    const ana = docs.find((d) => d.name === 'Ana')!.id
    const bia = docs.find((d) => d.name === 'Bia')!.id
    const generos = cls.listAttributes().find((a) => a.name === 'gender')!
    expect(cls.findDocumentsByAttribute(generos.id, 'female')).toEqual([ana, bia])
    const casado = cls.listAttributes().find((a) => a.name === 'Casado')!
    expect(cls.findDocumentsByAttribute(casado.id, 'Sim')).toEqual([ana])
  })
})
