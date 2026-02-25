# MapML | Industrial Intelligence Platform

A real-time industrial pollution monitoring and ML analysis platform.

## Local Development Setup

### Prerequisites
- **Node.js**: v18 or higher
- **npm**: v9 or higher

### 1. Installation
Clone the repository and install dependencies:
```bash
npm install
```

### 2. Database Setup
Initialize the local SQLite database from the industrial assets CSV:
```bash
npm run db:migrate
```
This will create a `mapml.db` file in your root directory.

### 3. Environment Variables
Create a `.env` file in the root directory:
```env
# Optional: For AI Chat features
GEMINI_API_KEY=your_gemini_api_key

# Optional: For cloud database (Turso)
# TURSO_DATABASE_URL=libsql://your-db-name.turso.io
# TURSO_AUTH_TOKEN=your_auth_token
```

### 4. Start Development Server
```bash
npm run dev
```
The app will be available at `http://localhost:3000`.

---

## Cloud Deployment (Google Cloud Run / Docker)

### 1. Build the Application
```bash
npm run build
```

### 2. Docker Deployment
You can use the provided `Dockerfile` to containerize the application.

**Build the image:**
```bash
docker build -t mapml-app .
```

**Run locally with Docker:**
```bash
docker run -p 3000:3000 -e GEMINI_API_KEY=your_key mapml-app
```

### 3. Deploy to Google Cloud Run
```bash
gcloud run deploy mapml --source . --port 3000 --env-vars-file .env.yaml
```

## Cloud Deployment & Database Setup

### 1. Database: Turso (Recommended)
Turso is a distributed database based on libSQL (SQLite). It's perfect for this app.

1.  **Install Turso CLI**: `curl -sL https://get.turso.tech/install.sh | bash`
2.  **Login**: `turso auth login`
3.  **Create Database**: `turso db create mapml-db`
4.  **Get Credentials**:
    *   URL: `turso db show mapml-db --url`
    *   Token: `turso db tokens create mapml-db`
5.  **Migrate Data**:
    Set your local `.env` with these credentials and run:
    ```bash
    TURSO_DATABASE_URL=libsql://... TURSO_AUTH_TOKEN=... npm run db:migrate
    ```

### 1.5. Upload to GitHub
Before deploying to Render or Fly.io, you need to push your code to GitHub:

1.  **Create a new repository** on GitHub (do not initialize with README or License).
2.  **Initialize local Git**:
    ```bash
    git init
    git add .
    git commit -m "Initial commit: MapML Platform"
    ```
3.  **Link and Push**:
    ```bash
    git branch -M main
    git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
    git push -u origin main
    ```

---

### 2. Deploy to Render (Easiest for Express + WebSockets)
Render supports persistent servers and WebSockets out of the box.

1.  **Create a new "Web Service"** on Render (do NOT choose "Static Site", as this app requires a backend).
2.  **Connect your GitHub repository**.
3.  **Configure Settings**:
    *   **Runtime**: `Node`
    *   **Build Command**: `npm install && npm run build`
    *   **Start Command**: `npm start`
4.  **Add Environment Variables**:
    *   `TURSO_DATABASE_URL`: (Your Turso URL)
    *   `TURSO_AUTH_TOKEN`: (Your Turso Token)
    *   `GEMINI_API_KEY`: (Your Gemini API Key)
    *   `NODE_ENV`: `production`

---

### 3. Deploy to Fly.io (Best Performance)
Fly.io runs your app close to your users in Docker containers.

1.  **Install Flyctl**: `curl -L https://fly.io/install.sh | sh`
2.  **Login**: `fly auth login`
3.  **Launch**: `fly launch` (Follow prompts, it will detect the `Dockerfile`)
4.  **Set Secrets**:
    ```bash
    fly secrets set TURSO_DATABASE_URL="..." TURSO_AUTH_TOKEN="..." GEMINI_API_KEY="..."
    ```
5.  **Deploy**: `fly deploy`

---

### 4. Note on Vercel
While you can deploy the frontend to Vercel, the **WebSockets** and **Express Server** features of this app require a persistent environment. Vercel's serverless functions will time out for the simulation and real-time features. **Render or Fly.io are strongly recommended** for the full experience.

## Architecture
- **Frontend**: React 19, Tailwind CSS, Leaflet (Maps), Recharts.
- **Backend**: Express.js, WebSockets (Real-time ingestion).
- **ML Lab**: Pyodide (Python in the browser via WebAssembly).
- **Database**: LibSQL (SQLite compatible).
