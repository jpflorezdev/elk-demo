# Logstash Configuration Reference

This document describes the Logstash pipeline used in this project and how it correlates with the consumer application and Elasticsearch.

## Pipeline File

**Source**: `logstash/udp.conf`  
**Mounted in Docker** (see `docker-compose.yml`):

```
./logstash/udp.conf → /usr/share/logstash/pipeline/udp.conf
```

## Full Configuration

```ruby
input {
  udp {
    id => "nodejs_udp_logs"
    port => 7777
    codec => json
  }
}

filter {
  json {
    source => "message"
    skip_on_invalid_json => true
  }
}

output {
  elasticsearch {
    hosts => ["http://elasticsearch:9200"]
    index => "nodejs-%{+YYYY.MM.dd}"
  }
  stdout {
    codec => rubydebug
  }
}
```

## Input Section

| Setting | Value             | Correlation                                              |
|---------|-------------------|----------------------------------------------------------|
| `port`  | `7777`            | Must match `LOGSTASH` env var (e.g. `localhost:7777`)    |
| `codec` | `json`            | Consumer sends JSON via `logstash.js`; parsed into event |
| `id`    | `nodejs_udp_logs` | Pipeline identifier for debugging                        |

The consumer (`node-app/logstash.js`) creates a `udp4` socket with `dgram.createSocket("udp4")` and sends JSON payloads to this port. The `json` codec parses each UDP packet directly into a Logstash event, populating it with the fields from the JSON payload.

## Filter Section

| Setting               | Value     | Correlation                                   |
|-----------------------|-----------|-----------------------------------------------|
| `source`              | `message` | Fallback parse if codec doesn't fully extract |
| `skip_on_invalid_json`| `true`    | Prevents pipeline errors on malformed input   |

The `json` filter acts as a safety net. If the UDP `json` codec already parsed the payload, this filter is a no-op. If the payload arrives as a raw string in the `message` field, this filter extracts the JSON fields from it.

## Output Section

| Setting | Value                          | Correlation                                      |
|---------|--------------------------------|--------------------------------------------------|
| `hosts` | `http://elasticsearch:9200`    | Docker service name from `docker-compose.yml`    |
| `index` | `nodejs-%{+YYYY.MM.dd}`       | Daily indices; Kibana data view uses `nodejs-*`  |

The `stdout` output with `rubydebug` codec prints every event to the Logstash container logs, useful for debugging:

```bash
docker compose logs logstash
```

## Expected Log Payload

The consumer builds this JSON structure in `node-app/logstash.js`:

```json
{
  "@timestamp": "2026-02-21T12:00:00.000Z",
  "@version": 1,
  "app": "web-api",
  "environment": "development",
  "severity": "info",
  "type": "request-incoming",
  "fields": { "path": "/", "method": "GET", "ip": "127.0.0.1", "ua": "curl/8.0" },
  "host": "my-hostname"
}
```

These fields are indexed in Elasticsearch and queryable in Kibana (see [`kibana.md`](kibana.md) for KQL queries).

## Docker Correlation

From `docker-compose.yml`:

```yaml
logstash:
  image: docker.elastic.co/logstash/logstash:8.12.0
  depends_on:
    - elasticsearch
  volumes:
    - ./logstash/udp.conf:/usr/share/logstash/pipeline/udp.conf
  ports:
    - "5044:5044"
    - "7777:7777/udp"
  environment:
    - LS_JAVA_OPTS=-Xms512m -Xmx512m
```

- Port **7777/UDP** is exposed to the host so the consumer (running on the host) can send logs.
- Port **5044** is reserved for Beats agents (Filebeat, etc.); not used by this setup but available for future expansion.
- `depends_on: elasticsearch` ensures Elasticsearch starts before Logstash.
- `LS_JAVA_OPTS` allocates 512 MB heap for the Logstash JVM.

## Troubleshooting

| Issue                       | Check                                                                 |
|-----------------------------|-----------------------------------------------------------------------|
| No logs in Elasticsearch    | Consumer `LOGSTASH=localhost:7777`; Logstash container running        |
| Parse errors in Logstash    | Consumer sends valid JSON; inspect `logstash.js` payload              |
| Wrong index name            | Kibana data view `nodejs-*` must match `nodejs-%{+YYYY.MM.dd}`       |
| Logstash not starting       | Check JVM memory: `docker compose logs logstash`                      |
| Port conflict on 7777       | Ensure no other process uses UDP 7777: `lsof -i UDP:7777`            |

## Related Documentation

- [Architecture and Component Correlation](architecture.md) — full system diagram and port summary
- [Kibana Setup and Usage](kibana.md) — data views, visualizations, queries
- [README](../README.md) — quick start guide
