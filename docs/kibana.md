# Kibana Setup and Usage

This guide covers Kibana configuration for the ELK stack in this project. Kibana connects to Elasticsearch (defined in `docker-compose.yml`) and visualizes logs indexed by Logstash from the consumer service.

## Prerequisites

- ELK stack running: `docker compose up -d`
- Consumer sending logs: `NODE_ENV=development LOGSTASH=localhost:7777 node consumer.js` (from `node-app/`)
- Logstash indexing to `nodejs-%{+YYYY.MM.dd}` (see `logstash/udp.conf`)

## Accessing Kibana

1. Open **http://localhost:5601** in your browser.
2. Kibana connects to Elasticsearch at `http://elasticsearch:9200` (the Docker internal network name defined in `docker-compose.yml`).

## Creating a Data View (Kibana 8.x)

Data views replace the legacy "Index Patterns" in Kibana 8.x.

1. Go to **Management** → **Stack Management** → **Data Views**.
2. Click **Create data view**.
3. Configure:
   - **Name**: `nodejs-logs` (or any descriptive name)
   - **Index pattern**: `nodejs-*` — must match the index pattern in `logstash/udp.conf` (`index => "nodejs-%{+YYYY.MM.dd}"`)
   - **Timestamp field**: `@timestamp` — set by the consumer in `node-app/logstash.js`
4. Click **Save data view**.

## Viewing Logs in Discover

1. Go to **Analytics** → **Discover**.
2. Select the `nodejs-logs` data view from the dropdown.
3. Set the time range (top-right) to include when logs were generated.
4. Logs from the consumer will appear with the fields listed below.

## Log Field Reference

These fields are built in `node-app/logstash.js`, sent over UDP, parsed by the `json` codec in `logstash/udp.conf`, and indexed into Elasticsearch:

| Field         | Source in code                               | Example value                    |
|---------------|----------------------------------------------|----------------------------------|
| `@timestamp`  | `new Date().toISOString()` in `logstash.js`  | `2026-02-21T15:30:00.000Z`      |
| `@version`    | Hardcoded `1` in `logstash.js`               | `1`                              |
| `app`         | Hardcoded `"web-api"` in `logstash.js`       | `"web-api"`                      |
| `environment` | `NODE_ENV` env var (default `"development"`) | `"development"`                  |
| `severity`    | First arg to `log()` in `consumer.js`        | `"info"`, `"error"`, `"verbose"` |
| `type`        | Second arg to `log()` in `consumer.js`       | `"request-incoming"`, `"request-outgoing"`, `"request-failure"`, `"listen"` |
| `fields`      | Third arg to `log()` — context data          | `{ path: "/", method: "GET" }`   |
| `host`        | `os.hostname()` in `logstash.js`             | Machine hostname                 |

## Useful KQL Queries

Use these in the Discover search bar (KQL syntax):

| Query                           | What it finds                             |
|---------------------------------|-------------------------------------------|
| `severity: error`               | Error logs only                           |
| `severity: info`                | Info-level logs (requests, outgoing)      |
| `type: "request-incoming"`      | All incoming HTTP requests                |
| `type: "request-failure"`       | All failed requests (errors)              |
| `type: "request-outgoing"`      | Outbound calls to the producer            |
| `fields.path: "/error"`         | Requests to the `/error` endpoint         |
| `fields.method: "GET"`          | All GET requests                          |
| `app: "web-api"`                | All logs from the consumer app            |

## Visualizations

Once you have logs flowing, you can create visualizations in Kibana to monitor the consumer service. All visualizations below use the `nodejs-*` data view and a **Bar vertical** chart type with `@timestamp` on the horizontal axis and **Count of records** on the vertical axis.

### web-api incoming requests

Filtered by `app: web-api`. Shows the count of all incoming HTTP requests over time (`@timestamp` per 30 seconds). Every request to the consumer triggers a `request-incoming` log via the `onRequest` hook in `consumer.js`.

![web-api incoming requests visualization](../assets/screenshots/web-api-incoming-requests-visualization.png)

### web-api outgoing requests

Filtered by `type: request-outgoing`. Shows the count of outbound calls the consumer makes to the producer (`http://localhost:4000/recipes/42`) over time. Each bar corresponds to `request-outgoing` logs emitted in the `GET /` handler in `consumer.js`.

![web-api outgoing requests visualization](../assets/screenshots/web-api-outgoing-requests-visualization.png)

### web-api server starts

Filtered by `type: listen`. Uses a **Bar vertical stacked** chart with `@timestamp` per minute. Shows when the consumer service was started (the `listen` log emitted after `fastify.listen()` in `consumer.js`). Bars are sparse since server starts are infrequent compared to request logs.

![web-api server starts visualization](../assets/screenshots/web-api-server-starts-visualization.png)

### Creating a Visualization

1. Go to **Analytics** → **Visualize Library** → **Create visualization**.
2. Select **Bar vertical** (or another chart type).
3. Choose the `nodejs-logs` data view.
4. Set the horizontal axis to `@timestamp`.
5. Add a filter (e.g. `type: request-incoming`) to scope the data.
6. The vertical axis defaults to **Count of records**.
7. Save the visualization with a descriptive name.

## Dashboard

Combine the visualizations into a single dashboard for a unified view of the consumer service activity.

The **web-api overview** dashboard below shows all three visualizations side by side: incoming requests (top-left), outgoing requests (top-right), and server starts (bottom-left).

![web-api overview dashboard](../assets/screenshots/web-api-overview-dashboard.png)

### Creating the Dashboard

1. Go to **Analytics** → **Dashboard** → **Create dashboard**.
2. Click **Add from library** and select the visualizations you saved.
3. Arrange and resize panels as needed.
4. Save the dashboard (e.g. `web-api overview`).

## Correlation with Other Components

| Component      | File / Config              | Kibana relevance                                             |
|----------------|----------------------------|--------------------------------------------------------------|
| Docker         | `docker-compose.yml`       | Kibana container on port `5601`, ES on `9200`                |
| Logstash       | `logstash/udp.conf`        | Index `nodejs-%{+YYYY.MM.dd}` → data view pattern `nodejs-*`|
| Consumer       | `node-app/logstash.js`     | Defines log fields (`@timestamp`, `app`, `severity`, etc.)   |
| Consumer hooks | `node-app/consumer.js`     | Generates log types: `request-incoming`, `request-outgoing`, `request-failure`, `listen` |
| Producer       | `producer/producer.js`     | Serves `/recipes/:id`; consumer logs outgoing calls to it    |

## Troubleshooting

| Issue                        | Check                                                                |
|------------------------------|----------------------------------------------------------------------|
| No data in Discover          | Verify consumer is running with `LOGSTASH=localhost:7777`            |
| Wrong time range             | Adjust the time picker (top-right) to cover when logs were sent      |
| Missing fields               | Ensure data view uses `nodejs-*` matching the Logstash index         |
| No index matches `nodejs-*` | Check Logstash logs: `docker compose logs logstash`                  |
| Kibana not loading           | Verify container is running: `docker compose ps`                     |
