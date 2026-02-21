# ELK Stack - Centralized Logging for Node.js

A complete ELK (Elasticsearch, Logstash, Kibana) stack for centralized logging in a distributed Node.js microservices setup. A **consumer** service sends structured JSON logs to Logstash via UDP, while a **producer** service provides a recipe API that the consumer calls.

## Architecture

```
┌─────────────┐  HTTP GET /recipes/42  ┌─────────────┐
│  Consumer   │───────────────────────▶│  Producer   │
│  (Port 3000)│                        │  (Port 4000)│
└──────┬──────┘                        └─────────────┘
       │
       │ UDP :7777  (structured JSON)
       ▼
┌──────────────┐         ┌──────────────┐         ┌──────────────┐
│   Logstash   │────────▶│Elasticsearch │◀────────│    Kibana    │
│ (UDP  :7777) │  HTTP   │  (Port 9200) │  HTTP   │  (Port 5601) │
│ (TCP  :5044) │         │  single-node │         │              │
└──────────────┘         └──────────────┘         └──────────────┘
```

**Data flow**: Consumer receives HTTP requests → logs each request via UDP to Logstash (`node-app/logstash.js`) → Logstash parses the JSON and writes to Elasticsearch under the `nodejs-YYYY.MM.dd` index (`logstash/udp.conf`) → Kibana queries Elasticsearch to visualize logs (see [`docs/kibana.md`](docs/kibana.md)).

## Requirements

- **Node.js** v22.x (see `producer/package.json` `engines` field)
- **Docker** with the `docker compose` plugin (v2)
- **npm** for installing dependencies

## Project Structure

```
.
├── docker-compose.yml        # ELK stack containers (ES, Logstash, Kibana)
├── logstash/
│   └── udp.conf              # Logstash pipeline: UDP input → JSON filter → ES output
├── node-app/
│   ├── consumer.js           # Consumer API (Fastify, port 3000)
│   ├── logstash.js           # UDP log client — builds and sends JSON payloads
│   └── package.json          # Consumer dependencies (fastify, node-fetch)
├── producer/
│   ├── producer.js           # Producer API (Fastify, port 4000)
│   └── package.json          # Producer dependencies (fastify, node-fetch)
└── docs/
    └── kibana.md             # Kibana setup: data views, visualizations, dashboard
```

## Quick Start

### 1. Start the ELK stack

```bash
docker compose up -d
```

This starts three containers defined in `docker-compose.yml`:

| Container       | Image                          | Exposed Port(s)        |
|-----------------|--------------------------------|------------------------|
| `elasticsearch` | `elasticsearch:8.12.0`         | `9200`                 |
| `logstash`      | `logstash:8.12.0`              | `5044` (TCP), `7777` (UDP) |
| `kibana`        | `kibana:8.12.0`                | `5601`                 |

Wait until all services are healthy:

```bash
docker compose ps
```

### 2. Install dependencies

```bash
# Consumer
cd node-app && npm install && cd ..

# Producer
cd producer && npm install && cd ..
```

### 3. Start the Producer

The producer must be running before the consumer, since the consumer calls `http://localhost:4000/recipes/42` on every `GET /` request.

```bash
cd producer
node producer.js
```

Output: `Producer running at http://127.0.0.1:4000`

### 4. Start the Consumer

In a separate terminal, start the consumer with the required environment variables:

```bash
cd node-app
NODE_ENV=development LOGSTASH=localhost:7777 node consumer.js
```

- `NODE_ENV` — sets the `environment` field in every log entry (used in `logstash.js`)
- `LOGSTASH` — Logstash UDP endpoint in `host:port` format (must match the UDP port in `docker-compose.yml`)

The consumer starts on `http://127.0.0.1:3000`.

## Generating Logs

Send requests to the consumer to produce log entries:

```bash
# Successful request every 5 seconds — logs request-incoming + request-outgoing
watch -n5 curl http://localhost:3000

# Error request every 13 seconds — logs request-incoming + request-failure
watch -n13 curl http://localhost:3000/error
```

Logs flow: `consumer.js` hooks → `logstash.js` (UDP) → `logstash/udp.conf` (pipeline) → Elasticsearch index `nodejs-YYYY.MM.dd`.

## API Endpoints

### Consumer — port 3000 (`node-app/consumer.js`)

| Method | Path     | Description                                      | Log types generated                    |
|--------|----------|--------------------------------------------------|----------------------------------------|
| GET    | `/`      | Fetches recipe 42 from the producer, returns combined data | `request-incoming`, `request-outgoing` |
| GET    | `/error` | Throws an error to test error logging             | `request-incoming`, `request-failure`  |

### Producer — port 4000 (`producer/producer.js`)

| Method | Path           | Description                                   |
|--------|----------------|-----------------------------------------------|
| GET    | `/recipes/:id` | Returns recipe data (only `id=42` returns 200) |

## Log Structure

Every log entry is built in `node-app/logstash.js` and sent as a JSON payload over UDP to Logstash. The fields below are parsed by the `json` filter in `logstash/udp.conf` and indexed into Elasticsearch:

| Field         | Source                | Example                          |
|---------------|-----------------------|----------------------------------|
| `@timestamp`  | `new Date().toISOString()` in `logstash.js` | `2026-02-21T15:30:00.000Z`       |
| `@version`    | Hardcoded `1` in `logstash.js`              | `1`                              |
| `app`         | Hardcoded `"web-api"` in `logstash.js`      | `"web-api"`                      |
| `environment` | `NODE_ENV` env var (default `"development"`) | `"development"`                  |
| `severity`    | First argument to `log()` in `consumer.js`  | `"info"`, `"error"`, `"verbose"` |
| `type`        | Second argument to `log()` in `consumer.js` | `"request-incoming"`, `"request-outgoing"`, `"request-failure"`, `"listen"` |
| `fields`      | Third argument to `log()` — context data    | `{ path: "/", method: "GET" }`   |
| `host`        | `os.hostname()` in `logstash.js`            | Machine hostname                 |

## Viewing Logs in Kibana

Open **http://localhost:5601** and create a data view for the `nodejs-*` index pattern. For detailed instructions including visualizations and dashboard setup, see [`docs/kibana.md`](docs/kibana.md).

## Environment Variables

### Consumer (`node-app/consumer.js` + `node-app/logstash.js`)

| Variable   | Required | Default         | Description                            |
|------------|----------|-----------------|----------------------------------------|
| `NODE_ENV` | No       | `"development"` | Sets the `environment` log field       |
| `LOGSTASH` | **Yes**  | —               | Logstash UDP endpoint (`host:port`)    |

### Producer (`producer/producer.js`)

| Variable | Required | Default       | Description              |
|----------|----------|---------------|--------------------------|
| `HOST`   | No       | `"127.0.0.1"` | Address to bind to       |
| `PORT`   | No       | `4000`        | Port to listen on        |

## Troubleshooting

### Docker services not starting

- Elasticsearch needs at least **2 GB** of memory (configured via `ES_JAVA_OPTS=-Xms1g -Xmx1g` and `mem_limit: 2g` in `docker-compose.yml`).
- Check container logs: `docker compose logs -f`

### Consumer can't send logs to Logstash

- Verify Logstash is running: `docker compose ps`
- Check Logstash logs: `docker compose logs logstash`
- Confirm `LOGSTASH` env var matches the UDP port (`7777`) exposed in `docker-compose.yml`
- Ensure UDP port 7777 is not blocked by a firewall

### No logs appearing in Kibana

- Wait a few minutes for Elasticsearch to index the data.
- Verify the data view uses `nodejs-*` (must match the index in `logstash/udp.conf`: `nodejs-%{+YYYY.MM.dd}`).
- Check existing indices: `curl http://localhost:9200/_cat/indices?v`
- Verify Logstash stdout output: `docker compose logs logstash` (the `stdout { codec => rubydebug }` output in `udp.conf` prints every event).

### Producer not responding

- Confirm the producer is running on port `4000` (default in `producer.js`).
- Check that no other process is using port 4000.
- The consumer hardcodes `localhost:4000` as `TARGET` in `consumer.js`.

## Stopping Everything

```bash
# Stop ELK containers
docker compose down

# Stop Node.js services — press Ctrl+C in each terminal
```

## License

MIT — see [LICENSE](LICENSE).
