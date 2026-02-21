# Architecture and Component Correlation

This document describes how Docker services, Node.js applications, and log configuration interconnect in this ELK stack project.

## Overview

```
┌───────────────────────────────────────────────────────────────────────┐
│                        Docker Compose Network                         │
│  ┌─────────────┐  ┌─────────────┐  ┌────────────────────────────────┐ │
│  │Elasticsearch│  │   Kibana    │  │           Logstash             │ │
│  │  :9200      │  │   :5601     │  │  UDP :7777  (from udp.conf)    │ │
│  └──────▲──────┘  └──────▲──────┘  └──────────────▲─────────────────┘ │
│         │                │                        │                   │
└─────────┼────────────────┼────────────────────────┼───────────────────┘
          │ HTTP           │ HTTP                   │ UDP JSON
          │                │                        │
┌─────────┴────────────────┴────────────────────────┴───────────────────┐
│  Host Machine (Node.js processes)                                     │
│                                                                       │
│  ┌─────────────────┐  HTTP GET /recipes/42   ┌─────────────────┐      │
│  │ Consumer        │──────────────────────▶  │ Producer        │      │
│  │ node-app/       │  localhost:4000         │ producer/       │      │
│  │ consumer.js     │                         │ producer.js     │      │
│  │ :3000           │                         │ :4000           │      │
│  └────────┬────────┘                         └─────────────────┘      │
│           │                                                           │
│           │ logstash.js sends JSON via UDP to localhost:7777          │
│           │ (LOGSTASH env var)                                        │
└───────────┴───────────────────────────────────────────────────────────┘
```

## Component Correlation

### 1. Docker Compose (`docker-compose.yml`)

Defines three containerized ELK services:

| Service         | Image tag | Exposed ports            | Key config                                |
| --------------- | --------- | ------------------------ | ----------------------------------------- |
| `elasticsearch` | 8.12.0    | `9200`                   | Single-node, security disabled, 2 GB mem  |
| `kibana`        | 8.12.0    | `5601`                   | Connects to `http://elasticsearch:9200`   |
| `logstash`      | 8.12.0    | `5044` (TCP), `7777/udp` | Pipeline mounted from `logstash/udp.conf` |

**Logstash volume mount**: `./logstash/udp.conf` → `/usr/share/logstash/pipeline/udp.conf`

Start with: `docker compose up -d`

### 2. Logstash Pipeline (`logstash/udp.conf`)

| Section | Config                                   | Correlates with                                          |
| ------- | ---------------------------------------- | -------------------------------------------------------- |
| input   | `port => 7777`, `codec => json`          | Consumer's `LOGSTASH=localhost:7777` env var             |
| input   | UDP protocol                             | `node-app/logstash.js` uses `dgram.createSocket("udp4")` |
| filter  | `json { source => "message" }`           | Parses JSON payload built in `logstash.js`               |
| output  | `hosts => ["http://elasticsearch:9200"]` | Docker service name `elasticsearch`                      |
| output  | `index => "nodejs-%{+YYYY.MM.dd}"`       | Kibana data view pattern `nodejs-*`                      |
| output  | `stdout { codec => rubydebug }`          | Debug output in `docker compose logs logstash`           |

### 3. Consumer (`node-app/consumer.js` + `node-app/logstash.js`)

| Code / Config                 | Value                   | Correlates with                                 |
| ----------------------------- | ----------------------- | ----------------------------------------------- |
| `HOST`, `PORT`                | `127.0.0.1`, `3000`     | Consumer API address                            |
| `TARGET`                      | `localhost:4000`        | Producer host:port (`producer.js`)              |
| `LOGSTASH` env var            | e.g. `localhost:7777`   | Logstash UDP port in `docker-compose.yml`       |
| `NODE_ENV` env var            | e.g. `development`      | Stored as `environment` field in logs           |
| `log(severity, type, fields)` | Structured JSON payload | Parsed by Logstash `json` codec, indexed in ES  |
| `onRequest` hook              | Logs `request-incoming` | Visible in Kibana as `type: "request-incoming"` |
| `setErrorHandler`             | Logs `request-failure`  | Visible in Kibana as `type: "request-failure"`  |
| `GET /` handler               | Logs `request-outgoing` | Visible in Kibana as `type: "request-outgoing"` |
| `fastify.listen`              | Logs `listen`           | Visible in Kibana as `type: "listen"`           |

### 4. Producer (`producer/producer.js`)

| Code / Config      | Value                    | Correlates with                                   |
| ------------------ | ------------------------ | ------------------------------------------------- |
| `HOST` env var     | `127.0.0.1` (default)    | Consumer's `TARGET` host                          |
| `PORT` env var     | `4000` (default)         | Consumer's `TARGET` port                          |
| `GET /recipes/:id` | Only `id=42` returns 200 | Consumer calls `http://localhost:4000/recipes/42` |

### 5. Kibana (see [`kibana.md`](kibana.md))

| Setting              | Value                                                      | Correlates with                        |
| -------------------- | ---------------------------------------------------------- | -------------------------------------- |
| Data view pattern    | `nodejs-*`                                                 | Logstash index `nodejs-%{+YYYY.MM.dd}` |
| Timestamp field      | `@timestamp`                                               | Set in `node-app/logstash.js`          |
| Queryable log fields | `app`, `severity`, `type`, `environment`, `fields`, `host` | Built in `logstash.js`, indexed by ES  |

## Port Summary

| Port | Service       | Protocol | Used by                              |
| ---- | ------------- | -------- | ------------------------------------ |
| 3000 | Consumer      | HTTP     | `curl`, browser                      |
| 4000 | Producer      | HTTP     | Consumer (`fetch` in `consumer.js`)  |
| 5044 | Logstash      | TCP      | Reserved for Beats (not used here)   |
| 5601 | Kibana        | HTTP     | Browser                              |
| 7777 | Logstash      | UDP      | Consumer (`logstash.js` via `dgram`) |
| 9200 | Elasticsearch | HTTP     | Logstash output, Kibana queries      |

## Environment Variables

| Variable   | Component | Purpose                                |
| ---------- | --------- | -------------------------------------- |
| `NODE_ENV` | Consumer  | Stored as `environment` in log payload |
| `LOGSTASH` | Consumer  | Logstash UDP endpoint (`host:port`)    |
| `HOST`     | Producer  | Bind address (default `127.0.0.1`)     |
| `PORT`     | Producer  | Listen port (default `4000`)           |

## Related Documentation

- [Kibana Setup and Usage](kibana.md) — data views, visualizations, dashboard
- [Logstash Configuration Reference](logstash.md) — pipeline details and troubleshooting
- [README](../README.md) — quick start and API endpoints
