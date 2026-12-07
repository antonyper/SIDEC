# Tester access

The three frontends share one SIDEC backend and its user accounts. One tester account works on all three.

1. Ask the SIDEC owner (IntiOps) for a tester account. State who you are and the period of your test.
2. The owner creates an ADMIN tester account. The account's password is stored in the owner's secret store
   (HashiCorp Vault, path `clients-prod/sidec`) and is handed to you
   through a one-time secret link, never by email or chat in clear text, and never in this repository.
3. Export it only in your shell for the run: `export SIDEC_TESTER_USER=<user> SIDEC_TESTER_PASSWORD=<password>`.
   The scripts read these two variables and never write them to disk or to the results.
4. When your test ends, the owner rotates the password.

The data is the SIDEC demo seed (6 agencies, 6 products, 12 guides covering every state). Write flows create
records tagged `cmp-<run-id>`. Please do not change or delete other records.
