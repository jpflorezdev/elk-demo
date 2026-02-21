# ELK Stack - Logging Infrastructure

This directory contains a complete ELK (Elasticsearch, Logstash, Kibana) stack setup for centralized logging in a distributed Node.js application. The setup includes a consumer service that sends logs to Logstash via UDP, and a producer service that provides API endpoints.

## Description

This project demonstrates how to implement centralized logging using the ELK stack:
- **Elasticsearch**: Stores and indexes log data
- **Logstash**: Collects, processes, and forwards logs from Node.js applications
- **Kibana**: Provides visualization and analysis of log data
- **Consumer**: Fastify-based API service that logs requests and errors
- **Producer**: Fastify-based API service that provides recipe data

The consumer service sends structured JSON logs to Logstash via UDP, which then processes and stores them in Elasticsearch. You can visualize and query these logs using Kibana.

## Requirements

- **Node.js**: Version 22.x (required; see `engines` in `package.json`). If you use [nvm](https://github.com/nvm-sh/nvm), run `nvm use 22` before installing or running anything.
- **Docker**: Docker and Docker Compose installed and running
- **npm**: For installing Node.js dependencies

## Architecture

```
┌─────────────┐
│  Consumer   │───UDP (7777)───┐
│  (Port 3000)│                 │
└─────────────┘                 │
                                ▼
┌─────────────┐         ┌──────────────┐         ┌──────────────┐
│  Producer   │         │   Logstash   │────────▶│ Elasticsearch│
│  (Port 4000)│         │  (Port 7777) │         │  (Port 9200) │
└─────────────┘         └──────────────┘         └──────────────┘
                                                         │
                                                         ▼
                                                  ┌──────────────┐
                                                  │    Kibana    │
                                                  │  (Port 5601) │
                                                  └──────────────┘
```

## Setup Instructions

### 1. Start Docker Services

First, start the ELK stack services (Elasticsearch, Logstash, and Kibana):

```bash
cd elk
docker-compose up -d
```

This will start:
- **Elasticsearch** on port `9200`
- **Kibana** on port `5601`
- **Logstash** on ports `5044` (TCP) and `7777` (UDP)

Wait a few moments for all services to be ready. You can check the status with:

```bash
docker-compose ps
```

### 2. Install Dependencies

Use Node.js 22 (e.g. `nvm use 22`), then install dependencies once at the project root (shared by consumer and producer):

```bash
cd elk
nvm use 22
npm install
```

### 3. Start the Producer Service

The producer service must be running before starting the consumer, as the consumer makes requests to it.

```bash
cd elk
npm run start:producer
```

The producer will start on `http://127.0.0.1:4000` by default.

### 4. Start the Consumer Service

In a separate terminal, start the consumer service with the required environment variables:

```bash
cd elk
NODE_ENV=development LOGSTASH=localhost:7777 npm run start:consumer
```

The consumer will start on `http://127.0.0.1:3000` and will send logs to Logstash at `localhost:7777`.

## Running the Complete Stack

To make everything work, you need to run the following components simultaneously. Use Node.js 22 in any terminal where you run the Node services (e.g. `nvm use 22`).

1. **Docker services** (Elasticsearch, Logstash, Kibana):
   ```bash
   docker-compose up -d
   ```

2. **Producer service**:
   ```bash
   cd elk
   npm run start:producer
   ```

3. **Consumer service**:
   ```bash
   cd elk
   NODE_ENV=development LOGSTASH=localhost:7777 npm run start:consumer
   ```

## Generating Logs

To generate logs automatically, you can use the `watch` command to make periodic requests:

### Generate regular requests (every 5 seconds):
```bash
watch -n5 curl http://localhost:3000
```

### Generate error logs (every 13 seconds):
```bash
watch -n13 curl http://localhost:3000/error
```

These commands will create a steady stream of logs that will be sent to Logstash and indexed in Elasticsearch.

## Accessing Kibana

1. Open your browser and navigate to: `http://localhost:5601`

2. Configure the index pattern:
   - Go to **Management** → **Stack Management** → **Index Patterns**
   - Create an index pattern: `nodejs-*`
   - Select `@timestamp` as the time field
   - Click **Create index pattern**

3. View logs:
   - Go to **Analytics** → **Discover**
   - Select the `nodejs-*` index pattern
   - You should see logs from your consumer service

## Project Structure

```
elk/
├── docker-compose.yml          # Docker Compose configuration for ELK stack
├── package.json                # Shared dependencies and Node 22 engine
├── logstash/
│   └── udp.conf                # Logstash pipeline configuration
├── node-app/
│   ├── consumer.js             # Consumer service (Fastify API)
│   └── logstash.js             # Logstash UDP client module
└── producer/
    └── producer.js             # Producer service (Fastify API)
```

## API Endpoints

### Consumer Service (Port 3000)

- `GET /` - Makes a request to the producer and returns combined data
- `GET /error` - Generates an error for testing error logging

### Producer Service (Port 4000)

- `GET /recipes/:id` - Returns recipe data (only ID 42 is valid)

## Log Fields

The logs sent to Logstash include the following fields:

- `@timestamp`: ISO timestamp
- `@version`: Log version (1)
- `app`: Application name ("web-api")
- `environment`: Node environment (from NODE_ENV)
- `severity`: Log level (info, error, verbose)
- `type`: Log type (request-incoming, request-outgoing, request-failure, listen)
- `fields`: Additional context-specific fields
- `host`: Hostname

## Troubleshooting

### Docker services not starting
- Ensure Docker has enough memory allocated (at least 2GB for Elasticsearch)
- Check logs: `docker-compose logs`

### Consumer can't connect to Logstash
- Verify Logstash is running: `docker-compose ps`
- Check Logstash logs: `docker-compose logs logstash`
- Ensure UDP port 7777 is not blocked by firewall

### No logs appearing in Kibana
- Wait a few minutes for Elasticsearch to index the logs
- Verify the index pattern is correctly configured (`nodejs-*`)
- Check Elasticsearch indices: `curl http://localhost:9200/_cat/indices?v`

### Producer not responding
- Ensure the producer is running on port 4000
- Check producer logs for errors
- Verify no other service is using port 4000

## Stopping Services

To stop all services:

```bash
# Stop Docker services
docker-compose down

# Stop Node.js services
# Press Ctrl+C in the terminals running the consumer and producer
```

## Environment Variables

### Consumer Service

- `NODE_ENV`: Node environment (default: "development")
- `LOGSTASH`: Logstash host and port (required, format: "host:port")

### Producer Service

- `HOST`: Host to bind to (default: "127.0.0.1")
- `PORT`: Port to listen on (default: 4000)
