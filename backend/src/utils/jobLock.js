// Distributed lock for scheduled jobs.
//
// Every API replica runs the same cron ticks, so without a lock a job fires
// once per replica — two instances would send the daily push to every user
// twice. A "already ran today" flag read-then-written isn't enough on its own:
// two replicas read it in the same millisecond, both see "not yet", and both
// send. The claim below is a single atomic INSERT, so exactly one replica wins.
//
// Postgres rather than Redis on purpose: the job must not depend on Redis
// credentials being writable. A read-only Redis token would make every claim
// fail and silently stop the job forever, which is worse than the duplicate
// this guards against.
const pool = require('../config/database');
const logger = require('../config/logger');

const CLAIMED_BY = `pid:${process.pid}`;

// Claim a run. Returns true only for the replica that inserted the row.
const acquireJobLock = async (jobName, runKey) => {
  try {
    const { rowCount } = await pool.query(
      `INSERT INTO job_runs (job_name, run_key, claimed_by) VALUES ($1, $2, $3)
       ON CONFLICT (job_name, run_key) DO NOTHING`,
      [jobName, runKey, CLAIMED_BY]
    );
    return rowCount === 1;
  } catch (e) {
    // Includes the case where the table doesn't exist yet (migration not run).
    // Fail closed: a skipped run is recoverable, a duplicate push isn't.
    logger.warn('Job lock unavailable — skipping run to avoid duplicates', { job: jobName, error: e.message });
    return false;
  }
};

// Give the claim back so a later tick can retry, rather than the work being
// skipped until the run_key rolls over.
const releaseJobLock = async (jobName, runKey) => {
  try {
    await pool.query('DELETE FROM job_runs WHERE job_name = $1 AND run_key = $2', [jobName, runKey]);
  } catch (e) {
    logger.warn('Job lock release failed', { job: jobName, error: e.message });
  }
};

// Run fn only if this replica wins the claim; release it again if fn throws.
// Returns true if this replica actually ran the work.
const runLocked = async (jobName, runKey, fn) => {
  if (!(await acquireJobLock(jobName, runKey))) return false;
  try {
    await fn();
    return true;
  } catch (e) {
    await releaseJobLock(jobName, runKey);
    throw e;
  }
};

module.exports = { acquireJobLock, releaseJobLock, runLocked };
