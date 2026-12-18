# Security

CI Night Doctor is being tested against the repository's own shipping sample. Treat logs, source text, and candidate patches as untrusted inputs. The handover agents have no filesystem or shell tools. The local CLI accepts a simple case name and keeps its checkpoints in owner-controlled directories under `runs/`. Checkpoints are written to an exclusive temporary file and renamed after the write completes.

Please report a vulnerability privately through GitHub's repository security reporting feature. Keep credentials and details that would expose them out of public issues, pull requests, and logs. Rotate an exposed credential before removing copies of it.
