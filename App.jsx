import { useEffect, useMemo, useRef, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { xml } from '@codemirror/lang-xml';
import { oneDark } from '@codemirror/theme-one-dark';
import {
  Activity, AlertCircle, AlertTriangle, ArrowDownToLine, ArrowRight, Check, CheckCircle2,
  ChevronDown, Code2, Copy, FileCode2, FileUp, History, Info, Layers3,
  ListChecks, LoaderCircle, LockKeyhole, Plus, RotateCcw, Sparkles, WandSparkles, X,
} from 'lucide-react';
import {
  applyAttributePatches, attributeOptions, summarizeElements, validateXml,
} from './lib/xmlTools.js';

const EXAMPLES = [
  'Crie uma transição de zoom com blur e flash no ritmo de uma batida.',
  'Quero um shake curto e intenso para destacar o momento principal.',
  'Faça um zoom suave de entrada, com aparência cinematográfica.',
  'Adicione um efeito de flash rápido entre duas cenas.',
];

const DEFAULT_SETTINGS = {
  editType: 'Projeto completo',
  duration: 3,
  fps: 30,
  ratio: '9:16',
  intensity: 'Média',
  style: 'Dinâmico',
  experience: 'Intermediário',
};

const HISTORY_KEY = 'am-xml-studio-history-v1';
const MAX_FILE_SIZE = 2 * 1024 * 1024;

function readHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

function formatTime(value) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
}

function App() {
  const [prompt, setPrompt] = useState('');
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [referenceXml, setReferenceXml] = useState('');
  const [referenceName, setReferenceName] = useState('');
  const [outputXml, setOutputXml] = useState('');
  const [spec, setSpec] = useState(null);
  const [summary, setSummary] = useState('');
  const [clarifyingQuestion, setClarifyingQuestion] = useState(null);
  const [clarificationAnswer, setClarificationAnswer] = useState('');
  const [patches, setPatches] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [history, setHistory] = useState(readHistory);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [manualField, setManualField] = useState('');
  const [manualValue, setManualValue] = useState('');
  const [activeTab, setActiveTab] = useState('editor');
  const fileInputRef = useRef(null);

  useEffect(() => {
    fetch('/api/health')
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (data) setAiConfigured(Boolean(data.aiConfigured)); })
      .catch(() => setAiConfigured(false));
  }, []);

  useEffect(() => {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 20))); } catch { /* storage may be disabled */ }
  }, [history]);

  const xmlStatus = useMemo(() => validateXml(outputXml), [outputXml]);
  const structureInfo = useMemo(() => referenceXml ? summarizeElements(referenceXml) : null, [referenceXml]);
  const fields = useMemo(() => referenceXml ? attributeOptions(referenceXml) : [], [referenceXml]);
  const activePatchCount = patches.filter((patch) => patch.approved).length;

  function announce(type, message) {
    setNotice({ type, message });
    window.clearTimeout(announce.timer);
    announce.timer = window.setTimeout(() => setNotice(null), 4200);
  }

  function updateSetting(key, value) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  async function importReference(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.xml')) {
      announce('error', 'Selecione um arquivo com extensão .xml.');
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      announce('error', 'O arquivo ultrapassa o limite de 2 MB.');
      return;
    }
    try {
      const content = await file.text();
      const validation = validateXml(content);
      if (!validation.valid) {
        announce('error', `Não foi possível importar: ${validation.message}`);
        return;
      }
      setReferenceXml(content);
      setReferenceName(file.name);
      setOutputXml(content);
      setSpec(null);
      setPatches([]);
      setWarnings(['Referência carregada. Nenhuma alteração foi aplicada ainda.']);
      setSummary('XML de referência pronto para análise.');
      announce('success', 'XML de referência importado e validado sintaticamente.');
    } catch {
      announce('error', 'Não foi possível ler esse arquivo.');
    }
  }

  async function generate(promptToUse = prompt) {
    if (promptToUse.trim().length < 3) {
      announce('error', 'Descreva a edição antes de gerar.');
      return;
    }
    if (!referenceXml) {
      announce('warning', 'Importe um XML válido do Alight Motion. Sem referência, não é seguro inventar a estrutura do projeto.');
      return;
    }
    const validation = validateXml(referenceXml);
    if (!validation.valid) {
      announce('error', `A referência deixou de ser válida: ${validation.message}`);
      return;
    }
    setBusy(true);
    setActiveTab('review');
    try {
      const structure = summarizeElements(referenceXml).nodes.map((node) => ({
        path: node.path,
        tag: node.tag,
        attributes: node.attributes.map(({ name, value }) => ({ name, value })),
      }));
      const response = await fetch('/api/interpret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: promptToUse, settings, structure }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Falha ao interpretar o pedido.');
      setSpec(result.spec || null);
      setSummary(result.summary || 'Especificação interpretada.');
      setClarifyingQuestion(result.question || null);
      setClarificationAnswer('');
      setPatches((result.patches || []).map((patch) => ({ ...patch, approved: false })));
      setWarnings(result.warnings || []);
      announce('success', result.engine === 'ai' ? 'Sugestões recebidas da IA. Revise antes de aplicar.' : 'Especificação criada localmente. Confira os ajustes manuais.');
    } catch (error) {
      announce('error', error.message || 'Não foi possível gerar a especificação.');
    } finally {
      setBusy(false);
    }
  }

  function submitClarification() {
    if (!clarificationAnswer.trim()) {
      announce('warning', 'Responda à pergunta para continuar.');
      return;
    }
    const nextPrompt = `${prompt}\nDetalhe adicional: ${clarificationAnswer.trim()}`;
    setPrompt(nextPrompt);
    setClarifyingQuestion(null);
    generate(nextPrompt);
  }

  function updateSpec(key, value) {
    setSpec((current) => ({ ...current, [key]: value }));
  }

  function addManualPatch() {
    const field = fields.find((item) => item.id === manualField);
    if (!field) {
      announce('warning', 'Escolha um atributo existente na referência.');
      return;
    }
    const exists = patches.some((patch) => patch.path === field.path && patch.attribute === field.attribute);
    if (exists) {
      announce('warning', 'Esse atributo já está na lista. Edite a sugestão existente.');
      return;
    }
    setPatches((current) => [...current, {
      path: field.path,
      attribute: field.attribute,
      value: manualValue,
      reason: 'Alteração manual solicitada por você.',
      approved: true,
      source: 'Manual',
    }]);
    setManualField('');
    setManualValue('');
  }

  function saveToHistory(xmlText, label) {
    const item = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      prompt: prompt || label || 'XML editado manualmente',
      xml: xmlText,
      createdAt: new Date().toISOString(),
      fileName: referenceName || 'projeto.xml',
    };
    setHistory((current) => {
      const candidates = [item, ...current.filter((entry) => entry.xml !== xmlText)];
      const kept = [];
      let totalBytes = 0;
      for (const entry of candidates) {
        const bytes = new Blob([entry.xml]).size;
        if (kept.length >= 10 || totalBytes + bytes > 3 * 1024 * 1024) continue;
        kept.push(entry);
        totalBytes += bytes;
      }
      return kept;
    });
  }

  function applyApprovedPatches() {
    const approved = patches.filter((patch) => patch.approved);
    if (!approved.length) {
      announce('warning', 'Marque ao menos uma alteração para aplicar.');
      return;
    }
    try {
      const baseXml = outputXml || referenceXml;
      const baseValidation = validateXml(baseXml);
      if (!baseValidation.valid) throw new Error(`Corrija o XML no editor antes de aplicar: ${baseValidation.message}`);
      const updated = applyAttributePatches(baseXml, approved);
      setOutputXml(updated);
      setActiveTab('editor');
      saveToHistory(updated, 'XML gerado');
      announce('success', `${approved.length} alteração(ões) aplicada(s). Estrutura e nomes de atributos preservados.`);
    } catch (error) {
      announce('error', error.message || 'Não foi possível aplicar as alterações.');
    }
  }

  function copyXml() {
    if (!outputXml) return;
    if (!navigator.clipboard?.writeText) {
      announce('error', 'A cópia automática não está disponível neste navegador. Selecione o conteúdo no editor.');
      return;
    }
    navigator.clipboard.writeText(outputXml)
      .then(() => announce('success', 'XML copiado.'))
      .catch(() => announce('error', 'Não foi possível acessar a área de transferência.'));
  }

  function downloadXml() {
    if (!xmlStatus.valid) {
      announce('error', 'Corrija os erros de sintaxe antes de baixar.');
      return;
    }
    const blob = new Blob([outputXml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'am-xml-studio-projeto.xml';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    saveToHistory(outputXml, 'XML baixado');
    announce('success', 'Download do XML iniciado.');
  }

  function clearWorkspace() {
    setPrompt('');
    setOutputXml(referenceXml);
    setSpec(null);
    setClarifyingQuestion(null);
    setClarificationAnswer('');
    setSummary('Área limpa. Sua referência foi mantida.');
    setPatches([]);
    setWarnings([]);
    setActiveTab('editor');
    announce('success', 'Prompt e sugestões limpos. O XML de referência foi mantido.');
  }

  function loadHistoryItem(item) {
    setOutputXml(item.xml);
    setPrompt(item.prompt);
    setActiveTab('editor');
    announce('success', `Geração de ${formatTime(item.createdAt)} carregada.`);
  }

  function togglePatch(index, checked) {
    setPatches((current) => current.map((patch, patchIndex) => patchIndex === index ? { ...patch, approved: checked } : patch));
  }

  function updatePatch(index, value) {
    setPatches((current) => current.map((patch, patchIndex) => patchIndex === index ? { ...patch, value } : patch));
  }

  function removePatch(index) {
    setPatches((current) => current.filter((_, patchIndex) => patchIndex !== index));
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#inicio" aria-label="AM XML Studio, início">
          <span className="brand-mark"><Activity size={20} strokeWidth={2.5} /></span>
          <span className="brand-copy"><strong>AM XML <em>Studio</em></strong><small>EDITOR EXPERIMENTAL</small></span>
        </a>
        <div className="topbar-right">
          <span className="safe-indicator"><span className="status-dot" /> {aiConfigured ? 'IA no servidor' : 'Modo local'}</span>
          <a href="#sobre" className="top-link">Sobre o projeto</a>
        </div>
      </header>

      <main id="inicio" className="main-wrap">
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow"><Sparkles size={14} /> CRIE COM SUA REFERÊNCIA</div>
            <h1>Sua ideia. Seu ritmo.<br /><span>Seu próximo XML.</span></h1>
            <p>Descreva a edição em palavras. Revise a especificação e aplique mudanças com controle sobre a estrutura do seu projeto.</p>
          </div>
          <div className="hero-decoration" aria-hidden="true">
            <div className="orbit orbit-one" /><div className="orbit orbit-two" />
            <div className="hero-glyph"><Code2 size={54} strokeWidth={1.2} /></div>
            <span className="glyph-dot dot-a" /><span className="glyph-dot dot-b" />
          </div>
        </section>

        <div className="workspace-grid">
          <section className="left-column">
            <div className="panel prompt-panel">
              <div className="panel-heading">
                <div><span className="step-index">01</span><div><h2>Descreva sua edição</h2><p>Escreva como você explicaria para um editor.</p></div></div>
                <span className="optional-label">LINGUAGEM NATURAL</span>
              </div>
              <label className="sr-only" htmlFor="prompt">Descreva a edição que deseja criar</label>
              <textarea
                id="prompt"
                className="prompt-input"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                maxLength={2000}
                placeholder="Ex.: Crie uma transição de zoom com blur e flash no ritmo de uma batida..."
              />
              <div className="prompt-footer"><span>{prompt.length}/2000 caracteres</span><span>Seja específico sobre movimento, ritmo e estilo.</span></div>
              <div className="examples-area">
                <span className="field-label">EXPERIMENTE UM EXEMPLO</span>
                <div className="example-chips">
                  {EXAMPLES.map((example) => <button className="example-chip" key={example} onClick={() => setPrompt(example)}>{example}</button>)}
                </div>
              </div>
            </div>

            <div className="panel settings-panel">
              <div className="panel-heading compact-heading">
                <div><span className="step-index">02</span><div><h2>Parâmetros do projeto</h2><p>Controles opcionais para orientar a interpretação.</p></div></div>
                <span className="optional-label">OPCIONAL</span>
              </div>
              <div className="settings-grid">
                <label className="field"><span>Tipo de edição</span><select value={settings.editType} onChange={(e) => updateSetting('editType', e.target.value)}><option>Projeto completo</option><option>Transição</option><option>Shake</option><option>Zoom</option><option>Texto</option><option>Cor</option><option>Efeito</option></select></label>
                <label className="field"><span>Duração (seg.)</span><input type="number" min="0.1" max="600" step="0.1" value={settings.duration} onChange={(e) => updateSetting('duration', e.target.value)} /></label>
                <label className="field"><span>Taxa de quadros</span><select value={settings.fps} onChange={(e) => updateSetting('fps', Number(e.target.value))}><option value={24}>24 FPS</option><option value={25}>25 FPS</option><option value={30}>30 FPS</option><option value={50}>50 FPS</option><option value={60}>60 FPS</option><option value={120}>120 FPS</option></select></label>
                <label className="field"><span>Proporção</span><select value={settings.ratio} onChange={(e) => updateSetting('ratio', e.target.value)}><option>9:16</option><option>16:9</option><option>1:1</option><option>4:5</option></select></label>
                <label className="field"><span>Intensidade</span><select value={settings.intensity} onChange={(e) => updateSetting('intensity', e.target.value)}><option>Suave</option><option>Média</option><option>Alta</option><option>Extrema</option></select></label>
                <label className="field"><span>Estilo visual</span><select value={settings.style} onChange={(e) => updateSetting('style', e.target.value)}><option>Dinâmico</option><option>Cinematográfico</option><option>Minimalista</option><option>Vibrante</option><option>Suave</option><option>Glitch</option></select></label>
                <label className="field field-wide"><span>Nível de experiência</span><select value={settings.experience} onChange={(e) => updateSetting('experience', e.target.value)}><option>Iniciante</option><option>Intermediário</option><option>Avançado</option></select></label>
              </div>
            </div>

            <div className="panel reference-panel">
              <div className="panel-heading compact-heading">
                <div><span className="step-index">03</span><div><h2>XML de referência</h2><p>Importe um projeto válido para manter a estrutura original.</p></div></div>
                {referenceXml && <span className="loaded-pill"><Check size={12} /> CARREGADO</span>}
              </div>
              <input ref={fileInputRef} type="file" accept=".xml,application/xml,text/xml" className="hidden-input" onChange={(e) => importReference(e.target.files?.[0])} />
              <div className={`upload-dropzone ${referenceXml ? 'has-file' : ''}`}>
                <div className="upload-icon"><FileUp size={22} /></div>
                <div className="upload-text"><strong>{referenceName || 'Escolha um XML de referência'}</strong><span>{referenceXml ? `${(new Blob([referenceXml]).size / 1024).toFixed(1)} KB · ${structureInfo?.nodeCount || 0} elementos reconhecidos` : 'Somente arquivos .xml · máximo de 2 MB'}</span></div>
                <button className="secondary-button upload-button" onClick={() => fileInputRef.current?.click()}><FileUp size={15} /> {referenceXml ? 'Trocar arquivo' : 'Importar XML'}</button>
              </div>
              {referenceXml && <div className="reference-meta"><span><CheckCircle2 size={13} /> Sintaxe XML válida</span><button onClick={() => { setReferenceXml(''); setReferenceName(''); setOutputXml(''); setPatches([]); setSpec(null); setWarnings([]); setSummary(''); }}>Remover referência <X size={12} /></button></div>}
              <div className="reference-note"><LockKeyhole size={14} /><span>O arquivo é processado no navegador para inspeção estrutural. O servidor recebe apenas os nomes dos elementos e atributos, não o conteúdo completo do XML.</span></div>
            </div>

            <div className="action-row">
              <button className="primary-button generate-button" onClick={generate} disabled={busy || !prompt.trim()}>
                {busy ? <LoaderCircle className="spin" size={18} /> : <WandSparkles size={18} />}
                {busy ? 'Interpretando pedido...' : (spec ? 'Gerar novamente' : 'Gerar XML')} <ArrowRight size={17} />
              </button>
              <button className="ghost-button" onClick={clearWorkspace}><RotateCcw size={15} /> Limpar</button>
            </div>
            {!referenceXml && <p className="inline-warning"><Info size={14} /> Para gerar algo baseado no Alight Motion, importe primeiro um XML de exemplo válido.</p>}
          </section>

          <section className="right-column">
            <div className="panel output-panel">
              <div className="output-header">
                <div className="output-title"><span className="step-index">04</span><div><h2>Área de trabalho</h2><p>Revise a estrutura e o resultado.</p></div></div>
                <div className="output-actions">
                  <button className="icon-button" title="Copiar XML" aria-label="Copiar XML" onClick={copyXml} disabled={!outputXml}><Copy size={15} /></button>
                  <button className="icon-button" title="Baixar XML" aria-label="Baixar XML" onClick={downloadXml} disabled={!xmlStatus.valid}><ArrowDownToLine size={16} /></button>
                </div>
              </div>
              <div className="editor-tabs">
                <button className={activeTab === 'editor' ? 'active' : ''} onClick={() => setActiveTab('editor')}><Code2 size={14} /> Editor XML</button>
                <button className={activeTab === 'review' ? 'active' : ''} onClick={() => setActiveTab('review')}><ListChecks size={14} /> Revisão {patches.length > 0 && <span className="tab-count">{patches.length}</span>}</button>
              </div>

              {activeTab === 'editor' ? (
                <div className="editor-wrap">
                  <div className="editor-topline"><span><i className="file-dot" /> {outputXml ? 'projeto.xml' : 'aguardando-referencia.xml'}</span><span>XML</span></div>
                  <CodeMirror
                    value={outputXml}
                    height="430px"
                    extensions={[xml()]}
                    theme={oneDark}
                    onChange={(value) => setOutputXml(value)}
                    placeholder="Importe um XML de referência para começar. O editor também aceita edição manual."
                    basicSetup={{ lineNumbers: true, foldGutter: true, highlightActiveLine: true, autocompletion: false }}
                  />
                  <div className="validation-row">
                    <div className={`validation-status ${outputXml ? (xmlStatus.valid ? 'valid' : 'invalid') : 'neutral'}`}>
                      {outputXml ? (xmlStatus.valid ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />) : <Info size={14} />}
                      <span>{outputXml ? xmlStatus.message : 'Aguardando XML'}</span>
                    </div>
                    {xmlStatus.line && <span className="line-error">Linha {xmlStatus.line}, coluna {xmlStatus.column}</span>}
                  </div>
                  {outputXml && xmlStatus.valid && <div className="compat-warning"><AlertTriangle size={14} /><span>XML bem formado não significa compatibilidade confirmada. Teste o arquivo no Alight Motion antes de usar.</span></div>}
                  {outputXml && !xmlStatus.valid && <div className="error-detail">{xmlStatus.message}</div>}
                </div>
              ) : (
                <div className="review-content">
                  {!spec ? (
                    <div className="empty-state"><div className="empty-icon"><Sparkles size={24} /></div><strong>Nenhuma especificação ainda</strong><p>Descreva sua edição e clique em “Gerar XML” para interpretar o pedido.</p></div>
                  ) : (
                    <>
                      <div className="summary-card"><span className="field-label">RESUMO DA INTERPRETAÇÃO</span><p>{summary}</p></div>
                      {clarifyingQuestion && <div className="clarify-card"><div><Info size={15} /><strong>Precisamos de um detalhe</strong></div><p>{clarifyingQuestion}</p><div className="clarify-row"><input value={clarificationAnswer} onChange={(e) => setClarificationAnswer(e.target.value)} placeholder="Digite sua resposta..." onKeyDown={(e) => { if (e.key === 'Enter') submitClarification(); }} /><button className="secondary-button" onClick={submitClarification}>Responder <ArrowRight size={13} /></button></div></div>}
                      <div className="spec-card">
                        <div className="subsection-title"><div><h3>Especificação editável</h3><span>Confira antes de aplicar qualquer mudança.</span></div><span className="review-tag"><Sparkles size={12} /> RASCUNHO</span></div>
                        <div className="spec-grid">
                          <label className="field"><span>Tipo</span><input value={spec.editType || ''} onChange={(e) => updateSpec('editType', e.target.value)} /></label>
                          <label className="field"><span>Duração (seg.)</span><input type="number" min="0.1" max="600" step="0.1" value={spec.duration ?? ''} onChange={(e) => updateSpec('duration', Number(e.target.value))} /></label>
                          <label className="field"><span>FPS</span><input type="number" min="1" max="240" value={spec.fps ?? ''} onChange={(e) => updateSpec('fps', Number(e.target.value))} /></label>
                          <label className="field"><span>Proporção</span><input value={spec.ratio || ''} onChange={(e) => updateSpec('ratio', e.target.value)} /></label>
                          <label className="field"><span>Intensidade</span><input value={spec.intensity || ''} onChange={(e) => updateSpec('intensity', e.target.value)} /></label>
                          <label className="field"><span>Estilo</span><input value={spec.style || ''} onChange={(e) => updateSpec('style', e.target.value)} /></label>
                        </div>
                        <div className="effects-line"><span className="field-label">EFEITOS IDENTIFICADOS</span><div className="effect-chips">{(spec.effects || []).length ? spec.effects.map((effect) => <span key={effect}>{effect}</span>) : <small>Nenhum efeito específico identificado.</small>}</div></div>
                      </div>

                      <div className="patch-section">
                        <div className="subsection-title"><div><h3>Alterações sugeridas</h3><span>Somente atributos já encontrados no XML.</span></div><span className="patch-count">{patches.length} sugestões</span></div>
                        {patches.length ? patches.map((patch, index) => (
                          <div className={`patch-card ${patch.approved ? 'patch-approved' : ''}`} key={`${patch.path}-${patch.attribute}-${index}`}>
                            <div className="patch-head"><label className="patch-check"><input type="checkbox" checked={Boolean(patch.approved)} onChange={(e) => togglePatch(index, e.target.checked)} /><span className="fake-check"><Check size={11} /></span></label><div className="patch-address"><strong>@{patch.attribute}</strong><span>{patch.path}</span></div><span className={`source-tag ${patch.source === 'Manual' ? 'manual-tag' : ''}`}>{patch.source || 'IA'}</span><button className="tiny-remove" onClick={() => removePatch(index)} aria-label="Remover sugestão"><X size={14} /></button></div>
                            <label className="patch-value"><span>Novo valor</span><input value={patch.value} onChange={(e) => updatePatch(index, e.target.value)} /></label>
                            <p className="patch-reason">{patch.reason}</p>
                          </div>
                        )) : <div className="no-patches"><Info size={15} /><span>Nenhum atributo foi mapeado automaticamente. Você pode adicionar uma alteração manual escolhendo um campo existente abaixo.</span></div>}
                      </div>

                      <div className="manual-section">
                        <div className="subsection-title"><div><h3>Adicionar alteração manual</h3><span>Selecione um campo que já existe no arquivo.</span></div><ChevronDown size={16} /></div>
                        {fields.length ? <>
                          <label className="field"><span>Elemento e atributo</span><select value={manualField} onChange={(e) => { setManualField(e.target.value); const selected = fields.find((item) => item.id === e.target.value); setManualValue(selected?.value || ''); }}><option value="">Selecione um atributo...</option>{fields.map((field) => <option key={field.id} value={field.id}>{field.label}</option>)}</select></label>
                          <div className="manual-add-row"><label className="field"><span>Novo valor</span><input value={manualValue} onChange={(e) => setManualValue(e.target.value)} placeholder="Digite o novo valor" /></label><button className="secondary-button add-button" onClick={addManualPatch}><Plus size={15} /> Adicionar</button></div>
                        </> : <p className="muted-note">Importe um XML que contenha atributos para habilitar alterações manuais.</p>}
                      </div>
                      {warnings.length > 0 && <div className="warnings-box"><div><AlertTriangle size={15} /><strong>Avisos</strong></div>{warnings.map((warning, index) => <p key={`${index}-${warning}`}>{warning}</p>)}</div>}
                      <button className="primary-button apply-button" onClick={applyApprovedPatches} disabled={!activePatchCount}><CheckCircle2 size={17} /> Aplicar {activePatchCount || ''} alteração(ões) ao XML</button>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="panel elements-panel">
              <div className="elements-heading"><div><Layers3 size={16} /><h3>Elementos encontrados</h3></div><span>{structureInfo ? `${structureInfo.nodeCount} nós` : '—'}</span></div>
              {structureInfo ? <>
                <div className="tag-list">{structureInfo.tags.slice(0, 12).map((tag) => <span key={tag}>&lt;{tag}&gt;</span>)}{structureInfo.tags.length > 12 && <span>+{structureInfo.tags.length - 12}</span>}</div>
                <div className="attribute-count"><span>Atributos únicos</span><strong>{structureInfo.attributes.length}</strong></div>
              </> : <p className="muted-note">Os elementos do XML aparecerão aqui após a importação.</p>}
            </div>

            <div className="panel history-panel">
              <div className="elements-heading"><div><History size={16} /><h3>Histórico local</h3></div><button className="clear-history" onClick={() => { setHistory([]); announce('success', 'Histórico local apagado.'); }} disabled={!history.length}>Apagar tudo</button></div>
              {history.length ? <div className="history-list">{history.slice(0, 5).map((item) => <button className="history-item" key={item.id} onClick={() => loadHistoryItem(item)}><span className="history-icon"><FileCode2 size={15} /></span><span className="history-info"><strong>{item.prompt}</strong><small>{formatTime(item.createdAt)}</small></span><ArrowRight size={14} /></button>)}</div> : <p className="muted-note">Suas gerações aparecerão aqui. O histórico fica apenas neste navegador.</p>}
            </div>
          </section>
        </div>

        <section id="sobre" className="disclaimer-panel">
          <div className="disclaimer-icon"><Info size={18} /></div>
          <div><strong>Sobre a compatibilidade</strong><p>AM XML Studio é um projeto independente, não oficial e não afiliado ao Alight Motion. A validação verifica a sintaxe XML e a preservação dos atributos existentes; ela não confirma que o aplicativo aceitará ou reproduzirá o projeto. Sempre teste uma cópia do arquivo e mantenha seu original.</p></div>
        </section>
        <footer className="footer"><span>AM XML Studio <b>·</b> Ferramenta experimental</span><span>Feito para criar com mais controle.</span></footer>
      </main>

      {notice && <div className={`toast toast-${notice.type}`} role="status"><span>{notice.type === 'success' ? <CheckCircle2 size={17} /> : notice.type === 'error' ? <AlertCircle size={17} /> : <Info size={17} />}</span>{notice.message}<button aria-label="Fechar aviso" onClick={() => setNotice(null)}><X size={14} /></button></div>}
    </div>
  );
}

export default App;
