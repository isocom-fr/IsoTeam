#!/usr/bin/env bash
# Alerte de panne : Google interroge /api/sante toutes les 5 minutes et envoie un e-mail si le site ou la base ne répond plus.
# Depuis Cloud Shell : bash scripts/alerte-prod.sh adresse@exemple.fr   (relançable : ce qui existe est gardé)
set -euo pipefail
PROJECT=isoteams-c267c
HOTE=isoteams--isoteams-c267c.europe-west4.hosted.app
MAIL="${1:?Adresse e-mail à prévenir}"
NOM="IsoTeams disponible"
g() { gcloud --project "$PROJECT" --quiet "$@"; }

canal="$(g beta monitoring channels list --filter="type=email AND labels.email_address=$MAIL" --format='value(name)' 2>/dev/null | head -1)"
[ -n "$canal" ] || canal="$(g beta monitoring channels create --display-name="Alertes IsoTeams" --type=email --channel-labels="email_address=$MAIL" --format='value(name)')"
echo "› Destinataire : $canal"

controle="$(g monitoring uptime list-configs --format='value(name,displayName)' 2>/dev/null | grep -F "$NOM" | awk '{print $1}' | head -1 || true)"
[ -n "$controle" ] || controle="$(g monitoring uptime create "$NOM" --resource-type=uptime-url --resource-labels="host=$HOTE,project_id=$PROJECT" --protocol=https --path=/api/sante --period=5 --timeout=30 --format='value(name)')"
id="${controle##*/}"
echo "› Contrôle : $id"
[ -n "$id" ] || { echo "Contrôle introuvable"; exit 1; }

if g alpha monitoring policies list --format='value(displayName)' 2>/dev/null | grep -qxF "IsoTeams en panne"; then
  echo "› Alerte déjà en place"
else
  cat >/tmp/alerte.json <<J
{
  "displayName": "IsoTeams en panne",
  "combiner": "OR",
  "documentation": { "content": "IsoTeams ou sa base ne répond plus. Voir Console Firebase > App Hosting > journaux, puis Google Cloud > SQL > isoteams-pg.", "mimeType": "text/markdown" },
  "notificationChannels": ["$canal"],
  "conditions": [{
    "displayName": "/api/sante ne répond pas depuis 10 minutes",
    "conditionThreshold": {
      "filter": "resource.type = \"uptime_url\" AND metric.type = \"monitoring.googleapis.com/uptime_check/check_passed\" AND metric.labels.check_id = \"$id\"",
      "aggregations": [{ "alignmentPeriod": "600s", "perSeriesAligner": "ALIGN_NEXT_OLDER", "crossSeriesReducer": "REDUCE_COUNT_FALSE", "groupByFields": ["resource.label.host"] }],
      "comparison": "COMPARISON_GT", "thresholdValue": 1, "duration": "300s", "trigger": { "count": 1 }
    }
  }]
}
J
  g alpha monitoring policies create --policy-from-file=/tmp/alerte.json --format='value(name)'
fi
echo "ALERTE EN PLACE"
