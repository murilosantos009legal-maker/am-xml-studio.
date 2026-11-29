# AM XML Studio

Aplicação web experimental para interpretar descrições de edição e aplicar alterações conservadoras a um XML de referência. A estrutura interna do Alight Motion não é presumida nem inventada.

> **Importante:** este projeto não é oficial e não é afiliado ao Alight Motion. Validar a sintaxe XML não comprova que o Alight Motion aceitará ou reproduzirá o arquivo. Faça testes com cópias e mantenha o original.

## O que está implementado

- Interface responsiva com tema escuro, roxo e azul.
- Campo de prompt e exemplos clicáveis.
- Controles de tipo de edição, duração, FPS, proporção, intensidade, estilo e experiência.
- Importação de XML de referência, com validação sintática e limite de 2 MB.
- Inspeção dos elementos, caminhos e atributos existentes.
- Interpretação local básica do prompt, sem depender de uma API.
- Integração opcional com um endpoint de IA compatível com Chat Completions, usando chave somente no servidor.
- Revisão editável da especificação e aprovação individual das sugestões.
- Alterações manuais limitadas a atributos que já existem no XML.
- Aplicação das mudanças diretamente nos valores dos atributos, sem acrescentar ou remover tags/atributos; comentários, ordem, espaços e demais trechos do XML de referência são preservados.
- Editor XML com destaque de sintaxe, validação de bem-formação, copiar, baixar e limpar.
- Histórico local no navegador, com opção de apagar.
- Limites básicos de payload e taxa de requisições na API.

## Requisitos

- Node.js 18.18 ou superior (Node 20 LTS recomendado).
- npm.

## Instalação e execução

1. Extraia a pasta do projeto.
2. Abra um terminal dentro de `am-xml-studio`.
3. Instale as dependências:

   ```bash
   npm install
   ```

4. (Opcional) Configure a IA. Copie `.env.example` para `.env` e preencha as variáveis:

   ```env
   AI_API_URL=https://seu-provedor.example/v1/chat/completions
   AI_API_KEY=sua-chave-secreta
   AI_MODEL=nome-do-modelo
   PORT=3001
   ```

   O endpoint precisa aceitar o formato Chat Completions compatível com OpenAI. A chave fica apenas no servidor Node; não coloque segredos em arquivos `src/` nem em variáveis `VITE_`.

5. Inicie interface e servidor:

   ```bash
   npm run dev
   ```

6. Acesse `http://localhost:5173`.

A API roda em `http://localhost:3001`. O endpoint `/api/health` informa se a IA está configurada.

## Build de produção

```bash
npm run build
npm start
```

O comando `npm run build` gera os arquivos estáticos em `dist/`. Depois, `npm start` serve o frontend compilado e a API no mesmo processo Node (porta 3001 por padrão). Em produção, configure HTTPS no proxy reverso e encaminhe as requisições para esse processo.

## Fluxo de uso

1. Importe um `.xml` de projeto de referência que você já saiba que foi exportado do Alight Motion.
2. Escreva o que deseja alterar e ajuste os parâmetros opcionais.
3. Clique em **Gerar XML**. O servidor recebe o prompt e apenas a lista de caminhos/tags/nomes/valores dos atributos encontrados, não o XML completo.
4. Revise a especificação e cada patch sugerido. Sugestões da IA começam desmarcadas.
5. Para alterações não sugeridas, escolha manualmente um atributo existente e informe o novo valor.
6. Marque as alterações desejadas e clique em **Aplicar alterações ao XML**.
7. Confira a validação, revise o resultado e baixe o `.xml`.

## Compatibilidade e limitações deliberadas

- Sem um XML real de referência, o aplicativo **não gera uma estrutura de projeto do Alight Motion**. Isso evita criar tags ou atributos fictícios. O editor continua disponível para colar ou escrever manualmente um XML que você já conheça, mas o app não o identifica como compatível sem uma referência confiável.
- A interpretação local identifica termos e parâmetros básicos, mas não conhece o significado de atributos desconhecidos.
- Mesmo com IA configurada, as sugestões são apenas candidatas e precisam de aprovação humana. O servidor descarta patches direcionados a caminhos ou atributos ausentes.
- A aplicação atual altera somente valores de atributos que já existam. Ela não cria keyframes, efeitos, camadas, grupos, mídia ou propriedades que não estejam representados na referência.
- A validação automática confirma bem-formação XML e preservação dos nomes/caminhos de tags e atributos durante o patch. Ela não verifica semântica interna, recursos disponíveis na versão do Alight Motion, nem o resultado visual.
- O histórico é salvo no `localStorage` do navegador. Não há conta, sincronização ou envio automático de arquivos.

## Estrutura de pastas

```text
am-xml-studio/
├── index.html
├── package.json
├── vite.config.js
├── .env.example
├── README.md
├── server/
│   └── index.js
└── src/
    ├── main.jsx
    ├── App.jsx
    ├── styles.css
    └── lib/
        └── xmlTools.js
```

## Privacidade e segurança

- O XML de referência é lido e inspecionado no navegador.
- O endpoint de interpretação recebe a descrição, os parâmetros e o inventário de caminhos/tags/nomes de atributos para limitar as sugestões. Os valores originais dos atributos e o conteúdo XML completo não são enviados ao provedor de IA.
- Configure apenas provedores de IA confiáveis. Um endpoint de IA receberá o prompt e a estrutura resumida do arquivo.
- Para uso público, configure HTTPS, limites de requisição adicionais, autenticação e uma política de privacidade apropriada.
