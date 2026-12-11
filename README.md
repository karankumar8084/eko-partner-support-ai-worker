# EKO Partner Support AI Worker

An AI-powered partner support platform designed to simplify partner queries, transaction verification, support ticket management, knowledge retrieval, analytics, and refund workflow management.

The application combines a React-based frontend with a Node.js and Express backend, MongoDB database, and an AI-powered support worker using LangChain and Ollama.

---

## 1. Project Overview

EKO Partner Support AI Worker provides a centralized platform where partners can manage their business activities and receive AI-assisted support.

The system helps partners:
- Access their accounts securely.
- Monitor transactions and business analytics.
- Interact with an AI Support Worker.
- Create and manage support tickets.
- Access knowledge-base information.
- Submit and monitor refund requests.
- View important partner-related information.

---

## 2. Key Features

### Authentication
- Partner Login using email and password.
- New Partner Account Registration.
- JWT-based authentication.
- Password hashing using bcryptjs.
- Protected API routes.
- Authentication middleware.

### AI Support Worker
- Processes incoming partner queries.
- Classifies user intent.
- Extracts transaction-related information.
- Generates contextual AI responses.
- Uses conversation history and session context.
- Retrieves relevant knowledge-base information.
- Uses registered tools for supported operations.

### Transaction Management
- Transaction verification.
- Transaction search.
- Recent transaction retrieval.
- Transaction summaries.
- Transaction analytics.

### Support Ticket Management
- Create support tickets.
- Retrieve support ticket information.
- Manage partner support requests.
- Track ticket-related information.

### Refund Request Management
- View refund requests.
- Monitor refund request status.
- View transaction and ticket references.
- Track associated workflow IDs.
- Monitor completed and rejected requests.

### Analytics Dashboard
- Transaction analytics.
- Service performance information.
- Transaction trends.
- Business performance metrics.

### Knowledge Base
- Stores questions, answers, and categories.
- Generates embeddings using Ollama.
- Retrieves relevant information using cosine similarity.
- Supports configurable similarity thresholds.
- Provides relevant context to the AI worker.

### Workflow Management
- Creates refund workflows.
- Manages workflow execution states.
- Supports execution locks.
- Maintains workflow checkpoints.
- Supports human approval.
- Records workflow audit events.
- Handles failed and stale workflows through recovery logic.

### Tool Execution Governance
- Centralized tool registry.
- Role-based tool permissions.
- Zod-based input validation.
- Configurable execution timeout.
- Retry handling for selected read-only operations.
- Tool execution audit logging.
- Sensitive information redaction before audit storage.

---

## 3. Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| AI Framework | LangChain |
| AI Model | Ollama – Qwen2.5:3b |
| Embedding Model | Ollama – nomic-embed-text |
| Validation | Zod |
| Authentication | JWT, bcryptjs |
| API Communication | Axios, REST APIs |
| Development Tools | VS Code, Git, GitHub, Postman |

---

## 4. System Architecture

The application follows a modular architecture that separates frontend presentation, backend APIs, AI processing, knowledge retrieval, tool execution, and workflow management.

### High-Level System Architecture

```mermaid
flowchart TD
    A[Partner] --> B[React Frontend]

    B --> C[Express REST API]
    C --> D[Authentication Middleware]
    D --> E[Support Worker]

    E --> F[Intent Classifier]
    E --> G[Transaction Extractor]
    E --> H[AI Orchestrator]

    H --> I[LangChain and Ollama]
    H --> J[Conversation and Session Context]
    H --> K[Knowledge Base Retrieval]
    H --> L[Transaction Context]

    K --> M[Embedding Service]
    M --> N[MongoDB Knowledge Base]

    H --> O{Tool Required?}

    O -->|Yes| P[Tool Executor]
    O -->|No| Q[Response Generator]

    P --> R[Tool Registry and Permissions]
    R --> S[Zod Validation]
    S --> T[Business Tools]

    T --> U[Workflow Management]
    T --> V[MongoDB]

    U --> W[Workflow Executor]
    W --> X[Locks, Checkpoints and Audit]

    X --> V
    P --> Q
    Q --> B
```

### Architecture Components

| Component | Responsibility |
|---|---|
| React Frontend | Provides the partner dashboard and user interface. |
| Express REST API | Handles incoming API requests. |
| Authentication Middleware | Validates authentication and access permissions. |
| Support Worker | Coordinates support query processing. |
| Intent Classifier | Identifies the intent of incoming queries. |
| Transaction Extractor | Extracts transaction-related information. |
| AI Orchestrator | Coordinates AI responses, context retrieval, and tool usage. |
| Knowledge Base Service | Retrieves relevant knowledge-base information. |
| Tool Executor | Validates and executes registered tools. |
| Workflow Manager | Manages workflow states, locks, checkpoints, and approvals. |
| MongoDB | Stores application data and execution records. |

---

## 5. AI and Knowledge Base Architecture

The AI support worker uses LangChain with the Ollama Qwen2.5:3b model.

The Knowledge Base uses vector embeddings to retrieve relevant information for incoming partner queries.

### Knowledge Base Retrieval Architecture

```mermaid
flowchart TD
    A[Partner Query] --> B[AI Support Worker]

    B --> C[Knowledge Base Service]
    C --> D[Embedding Service]

    D --> E[Ollama Embedding Model]
    E --> F[Query Embedding]

    F --> G[MongoDB Knowledge Base]
    G --> H[Cosine Similarity Calculation]

    H --> I[Similarity Threshold Filtering]
    I --> J[Top Relevant Results]

    J --> K[AI Context]
    K --> L[Response Generation]
```

### Knowledge Retrieval Process

1. Questions and answers are stored in MongoDB.
2. The embedding service generates vector embeddings using `nomic-embed-text`.
3. Incoming queries are converted into embeddings.
4. Cosine similarity is calculated between the query and stored knowledge.
5. Results below the configured similarity threshold are excluded.
6. Relevant results are provided to the AI model as context.
7. The AI model generates a response using the available context.

The similarity threshold can be configured using `KB_MIN_SIMILARITY_SCORE`.

The AI prompt also instructs the model not to invent transaction details or policies when verified information is unavailable.

---

## 6. Harness Engineering and Tool Execution

The backend uses a centralized tool execution architecture to control how AI-requested operations are validated, authorized, executed, and logged.

### Tool Execution Architecture

```mermaid
flowchart TD
    A[AI Support Worker] --> B[Tool Executor]

    B --> C[Tool Registry]
    C --> D[Role Permission Check]
    D --> E[Zod Input Validation]

    E --> F[Execution Timeout]
    F --> G[Tool Handler]

    G --> H[Business Operation]
    H --> I[MongoDB]

    G --> J[Execution Result]
    J --> K[Audit Logging]

    K --> L[Data Redaction]
    L --> M[Tool Execution Log]

    J --> A
```

### Implemented Execution Controls

- Centralized tool registration.
- Role-based tool permissions.
- Zod-based input validation.
- Configurable execution timeout.
- Retry handling for selected read-only operations.
- Tool execution audit logging.
- Sensitive information redaction before audit storage.
- Safe error handling.

### Workflow Execution and Recovery

The workflow subsystem manages multi-step operations such as refund workflows.

```mermaid
flowchart TD
    A[Create Refund Workflow] --> B[Acquire Execution Lock]

    B --> C[Start Workflow]
    C --> D[Execute Workflow Step]

    D --> E[Save Checkpoint]
    E --> F{Approval Required?}

    F -->|Yes| G[Wait for Human Approval]
    G --> H{Approved?}

    H -->|No| I[Reject Workflow]
    H -->|Yes| J[Continue Execution]

    F -->|No| J

    J --> K[Simulate Refund]
    K --> L[Complete Workflow]

    D --> M{Execution Error?}
    M -->|Yes| N[Mark Workflow Failed]
    M -->|No| E

    N --> O[Workflow Recovery]
```

### Workflow Capabilities

- Workflow state management.
- Execution locks and lock renewal.
- Step-level execution status.
- Checkpoint persistence.
- Human approval handling.
- Audit event recording.
- Failed workflow handling.
- Stale workflow detection during server startup.

**Important:** Refund execution in this project is simulated. It does not initiate an actual payment-provider refund.

---

## 7. Frontend Modules

The application provides a centralized partner dashboard with the following modules.

| Module | Description |
|---|---|
| Login | Allows partners to sign in using email and password. |
| Create Account | Provides new partner account registration. |
| AI Support Worker | Allows partners to interact with the AI assistant. |
| Dashboard | Displays key metrics and an overview of partner activities. |
| Transactions | Provides access to transaction records and related information. |
| Analytics | Displays transaction trends, service performance, and analytics. |
| Support Tickets | Allows partners to view and manage support tickets. |
| Refund Requests | Displays refund requests and their associated workflow information. |
| Knowledge Base | Provides access to support knowledge and information. |
| Partner Profile | Displays logged-in partner information. |
| Logout | Allows users to end their authenticated session. |

### Refund Requests Dashboard

The Refund Requests page includes:

- Total Requests.
- Processing Requests.
- Waiting Approval.
- Completed Requests.
- Refund request listing.
- Transaction ID.
- Partner ID.
- Ticket ID.
- Workflow ID.
- Request status.
- Creation date.
- Refresh functionality.
- Pagination controls.

---

## 8. Backend Project Structure

```text
backend/
│
├── src/
│   ├── config/
│   │   └── database.js
│   │
│   ├── middleware/
│   │   ├── adminMiddleware.js
│   │   └── authMiddleware.js
│   │
│   ├── models/
│   │   ├── Conversation.js
│   │   ├── ConversationSession.js
│   │   ├── IdempotencyRecord.js
│   │   ├── KnowledgeBase.js
│   │   ├── Partner.js
│   │   ├── RefundRequest.js
│   │   ├── SupportTicket.js
│   │   ├── ToolExecutionLog.js
│   │   ├── Transaction.js
│   │   └── Workflow.js
│   │
│   ├── routes/
│   │   ├── adminRoutes.js
│   │   ├── authRoutes.js
│   │   ├── ticketRoutes.js
│   │   ├── transactionRoutes.js
│   │   └── workerRoutes.js
│   │
│   ├── seed/
│   │   ├── seedData.js
│   │   └── seedKnowledgeBase.js
│   │
│   ├── services/
│   │   ├── embeddingService.js
│   │   ├── idempotencyService.js
│   │   ├── knowledgeBaseService.js
│   │   └── memoryService.js
│   │
│   ├── tools/
│   │   ├── partnerAnalyticsTools.js
│   │   ├── ticketTool.js
│   │   ├── toolExecutor.js
│   │   ├── toolRegistry.js
│   │   ├── toolSchemas.js
│   │   ├── transactionTool.js
│   │   └── workflowTool.js
│   │
│   ├── utils/
│   │   └── dataRedactor.js
│   │
│   └── worker/
│       ├── aiModel.js
│       ├── intentClassifier.js
│       ├── responseGenerator.js
│       ├── supportWorker.js
│       ├── toolHandlers.js
│       ├── tools.js
│       ├── transactionExtractor.js
│       ├── workflowExecutor.js
│       ├── workflowManager.js
│       └── workflowRecovery.js
│
├── server.js
├── package.json
└── .env
```

## 9. Frontend Project Structure

```text
frontend/
│
├── src/
│   ├── components/
│   │   ├── AIChat.jsx
│   │   ├── AnalyticsFilters.jsx
│   │   ├── Header.jsx
│   │   ├── RecentTransactions.jsx
│   │   ├── ServicePerformance.jsx
│   │   ├── Sidebar.jsx
│   │   ├── StatCard.jsx
│   │   ├── SupportTickets.jsx
│   │   ├── TransactionStatus.jsx
│   │   ├── TransactionTrend.jsx
│   │   └── WelcomeCard.jsx
│   │
│   ├── pages/
│   │   ├── Analytics.jsx
│   │   ├── Dashboard.jsx
│   │   ├── KnowledgeBase.jsx
│   │   ├── Login.jsx
│   │   └── RefundRequests.jsx
│   │
│   ├── api.js
│   ├── App.jsx
│   └── main.jsx
│
└── package.json
```

---

## 10. Database Models

The backend uses MongoDB with Mongoose models.

| Model | Purpose |
|---|---|
| Partner | Stores partner information. |
| Transaction | Stores transaction records. |
| SupportTicket | Stores support tickets. |
| KnowledgeBase | Stores questions, answers, categories, and embeddings. |
| Conversation | Stores conversation information. |
| ConversationSession | Maintains session context. |
| Workflow | Stores workflow execution states and audit events. |
| RefundRequest | Stores refund request information. |
| ToolExecutionLog | Stores tool execution audit records. |
| IdempotencyRecord | Stores idempotency-related records. |

---

## 11. Prerequisites

Install the following before running the project:

- Node.js
- npm
- MongoDB
- Ollama
- Git

The application uses these Ollama models:

- `qwen2.5:3b`
- `nomic-embed-text`

---

## 12. Installation and Setup

### Step 1: Clone the Repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL

cd eko-partner-support-ai-worker
```

### Step 2: Backend Setup

```bash
cd backend

npm install
```

### Step 3: Configure Environment Variables

Create a `.env` file inside the backend directory.

```env
PORT=5000

MONGODB_URI=mongodb://127.0.0.1:27017/eko_support

JWT_SECRET=your_secure_jwt_secret

TOOL_TIMEOUT_MS=10000

KB_MIN_SIMILARITY_SCORE=0.65

WORKFLOW_STALE_AFTER_MS=300000
```

Replace the example MongoDB connection string and JWT secret with your own configuration.

### Step 4: Start MongoDB

Ensure that MongoDB is running and accessible through the configured connection string.

### Step 5: Install Ollama Models

Pull the AI model:

```bash
ollama pull qwen2.5:3b
```

Pull the embedding model:

```bash
ollama pull nomic-embed-text
```

Ensure Ollama is running locally at:

```text
http://localhost:11434
```

### Step 6: Initialize Knowledge Base

From the backend directory:

```bash
node src/seed/seedKnowledgeBase.js
```

This initializes the knowledge-base entries and their embeddings.

### Step 7: Start Backend Server

```bash
npm run dev
```

Backend server:

```text
http://localhost:5000
```

### Step 8: Frontend Setup

Open another terminal:

```bash
cd frontend

npm install

npm run dev
```

Open the local frontend URL displayed by Vite in your browser.

---

## 13. Configuration Reference

| Environment Variable | Description | Default |
|---|---|---|
| PORT | Backend server port | 5000 |
| MONGODB_URI | MongoDB connection string | No default |
| JWT_SECRET | JWT signing secret | No default |
| TOOL_TIMEOUT_MS | Tool execution timeout | 10000 ms |
| KB_MIN_SIMILARITY_SCORE | Knowledge retrieval threshold | 0.65 |
| WORKFLOW_STALE_AFTER_MS | Stale workflow timeout | 300000 ms |

---

## 14. Security Considerations

- JWT-based authentication.
- Password hashing using bcryptjs.
- Protected backend routes.
- Role-based tool permissions.
- Input validation using Zod.
- Sensitive information redaction in audit logs.
- Environment-based configuration.
- No credentials should be committed to the repository.

---

## 15. Future Improvements

- Production-grade vector database integration.
- Advanced workflow orchestration.
- Improved observability and monitoring.
- Automated evaluation of AI responses.
- Enhanced knowledge-base management.
- Integration with real payment and refund service providers.
- Expanded automated workflow recovery.

---

## 16. Important Notes

- The AI model runs locally through Ollama.
- Knowledge retrieval uses vector embeddings and cosine similarity.
- Tool execution is controlled through a centralized registry and permission checks.
- Workflow execution supports checkpoints, locks, audit events, and human approval.
- Refund processing is simulated and does not perform real financial transactions.
- Environment variables and credentials must remain private.

---

## 17. License

This project was developed as a partner support application and technical assignment.