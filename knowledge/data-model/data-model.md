# Data model

## asset
A piece of equipment the desk lends out.

| Column | Type | Rules |
|--------|------|-------|
| id | uuid | primary key |
| name | text | not null, at most 100 characters |
| tag | text | not null, unique |
| created_at | timestamptz | not null |
