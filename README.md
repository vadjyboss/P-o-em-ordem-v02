# PÃO EM ORDEM

Sistema de gestão operacional ponta-a-ponta para padarias e distribuidoras (com foco operacional em Cabo Verde e preparação de exportação contabilística compatível com Primavera).

---

## Fluxo Principal (Demo Day)

Para demonstração executiva, o circuito operacional principal percorre 4 etapas encadeadas:

`Encomenda` → `Produção` → `Guia de Remessa (Expedição)` → `Distribuição e Entrega`

Complementarmente, a aplicação suporta a cadeia completa em 8 módulos:

1. **Dashboard Operacional** (`src/components/DashboardView.tsx`) — visão diária de encomendas, produção, expedição, entregas e conferências.
2. **Clientes & Produtos** (`src/components/ClientsView.tsx`, `src/components/ProductsView.tsx`) — cadastros com código interno, NIF (9 dígitos), rotas e referência Primavera (`primaveraRef`).
3. **Encomendas** (`src/components/OrdersView.tsx`) — criação em rascunho/pendente, validação de horários de corte e máquina de estados controlada (`rascunho → pendente → confirmada → em_producao → pronta_expedicao → em_distribuicao → entregue / entregue_com_divergencia`).
4. **Produção** (`src/components/ProductionView.tsx`) — folhas diárias por turno (`manha` / `tarde`), contagem em lote e cálculo de desvios face ao planeado.
5. **Expedição (Guias de Remessa)** (`src/components/DeliveryNotesView.tsx`) — emissão retomável e idempotente de guias e linhas a partir de encomendas prontas; o cabeçalho só fica visível depois de todas as linhas serem persistidas, com anulação/retificação auditada.
6. **Distribuição e Entregas** (`src/components/DistributionsView.tsx`, `src/components/distributions/DeliveryDetailView.tsx`) — confirmação de saída, registo parcial ou conclusão de entrega (`entregue` / `entregue_com_divergencia`), recebedor e trilha de auditoria.
7. **Conferências & Devoluções** (`src/components/ConferencesView.tsx`, `src/components/conferences/*`) — conferência física pós-entrega sem confundir quantidade pendente com devolução, além de registo e retificação auditada de devoluções.
8. **Relatórios, Exportação Primavera & Configurações** (`src/components/ReportsView.tsx`, `src/components/SettingsView.tsx`) — volume líquido faturável em CVE por referência Primavera (CSV com UTF-8 BOM), rotas configuradas, perfis operacionais e regras de horário de corte.

---

## Arquitetura e Estrutura do Projeto

```text
src/
├── App.tsx                     # Orquestração de estado e subscrições Firestore por utilizador
├── firebase.ts                 # Inicialização Firebase App, Auth, Firestore (named DB) e ErrorBoundary
├── context/AuthContext.tsx     # Autenticação Google (email verificado obrigatório)
├── data/capeVerdeSeed.ts       # Dados de demonstração (Cabo Verde) isolados por flag isTestData
├── services/firestoreService.ts# Camada de acesso Firestore, gravações atómicas/retomáveis e validações
├── types/bakery.ts             # Tipos TypeScript e constantes de estado de todos os módulos
├── utils/                      # Lógica pura de negócio (production, dispatch, delivery, conference, reports, settings, validation)
└── components/                 # Interfaces modulares em React + Tailwind CSS
```

---

## Modelo de Dados e Segurança (`firebase-blueprint.json` & `firestore.rules`)

- **Esquema estrutural:** `firebase-blueprint.json` define as entidades (`Workspace`, `Client`, `Product`, `Order`, `OrderItem`, `ProductionSheet`, `ProductionItem`, `DeliveryNote`, `DeliveryNoteItem`, `Delivery`, `DeliveryItem`, `DeliveryConference`, `DeliveryConferenceItem`, `Return`, `ReturnItem`, `BakerySettings`, `RouteConfig`, `OperatorProfile`).
- **Regras Firestore (`firestore.rules`):**
  - Default-deny global (`allow read, write: if false;`).
  - Autenticação obrigatória com email verificado (`request.auth.token.email_verified == true`).
  - Isolamento por proprietário (`ownerId == request.auth.uid`) em leituras (`get` e `list`) e escritas.
  - Validação estrita de chaves, tipos, tamanhos, expressões regulares, timestamps do servidor (`request.time`), campos imutáveis e transições de estado com `diff(existing()).affectedKeys().hasOnly(...)`.
- **Segurança da Configuração Firebase (`firebase-applet-config.json`):**
  - A `apiKey` web do Firebase não é secreta, mas em ambiente público/produção deve ser **restringida por HTTP Referrer** (domínios autorizados da aplicação) na Google Cloud Console, com **Firebase App Check** ativado antes de abrir a utilizadores externos.

---

## Instalação, Execução e Testes

### Pré-requisitos
- Node.js 20+
- Projeto Firebase com Firestore e Google Auth configurados em `firebase-applet-config.json`

### Comandos disponíveis

```bash
# Instalar dependências
npm install

# Arrancar servidor de desenvolvimento (porta 3000)
npm run dev

# Correr suíte automática de testes de lógica de negócio (Vitest)
npm test

# Validar regras de segurança com ESLint + verificação de tipos TypeScript
npx eslint .
npm run lint

# Build de produção
npm run build
```

Suítes individuais disponíveis via `tsx`:
- `npx tsx firestore.rules.test.ts` (8 testes Stage 5 + 24 especificações adversariais)
- `npx tsx stage6.conferences.test.ts` (15 testes Stage 6)
- `npx tsx stage7.reports.test.ts` (6 testes Stage 7)
- `npx tsx stage8.settings.test.ts` (6 testes Stage 8)

Teste de regras Firestore com emulador (separado da suíte unitária):

```bash
npm run test:firestore-emulator
```

O comando inicia o emulador Firestore, executa `firestore.rules.emulator.test.ts` e termina-o. Requer Node.js, Java JDK 11+ e acesso à rede para o `npx` obter Firebase CLI/Emulator na primeira execução. Os testes unitários (`npm test`) não iniciam nem exigem o emulador.

---

## Equipa

| Membro | Contributo Principal |
| :--- | :--- |
| **Fraderson Henriques Lima** | Arquitetura técnica, modelação Firestore, implementação da aplicação React/TypeScript, regras de segurança (`firestore.rules`) e integração Primavera |
| **Maria** | Levantamento de requisitos operacionais de padaria, validação funcional do fluxo encomenda → produção → entrega, revisão de usabilidade e preparação do modelo de negócio |
| **Nereida** | Estruturação dos processos de expedição, conferência e devoluções, curadoria dos dados de demonstração, testes funcionais e preparação da apresentação para Demo Day |

---

## Limitações Conhecidas e Próximos Passos

1. **Modelo de acesso atual:** isolado por conta autenticada (`ownerId == request.auth.uid`); o acesso multi-utilizador por equipa/papel (`RBAC` real entre gestor, produção, expedição e distribuidor) está planeado como próxima fase após estabilização do fluxo operacional.
2. **Testes com Emulador Firestore:** execute `npm run test:firestore-emulator`; requer Java JDK 11+ e rede para obter Firebase CLI/Emulator na primeira execução.
3. **Hardening pré-produção:** aplicar restrições de HTTP Referrer à chave web na Google Cloud Console e ativar Firebase App Check antes do piloto em padaria real.

---

## Licença

Distribuído sob a licença **MIT**. Consulte o ficheiro [`LICENSE`](./LICENSE) para mais detalhes.
