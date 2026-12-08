// The test harness gate for Jenkins (declarative pipeline). Copy to Jenkinsfile and delete the language you do not use.
//
// NOT RUN: written from the Jenkins Pipeline documentation (declarative syntax, sh, archiveArtifacts, the CHANGE_AUTHOR
// variable of multibranch pull requests), on 8 December 2026. The GitHub Actions template (ci-github-actions.yml) is
// the one whose steps a test runs. Try this on a branch.
//
// The same five things as on any host:
//   1. a clean checkout every run: Jenkins keeps the workspace between builds, so `git clean -fdx` first;
//   2. a report folder outside the checkout (a fresh temporary folder);
//   3. the test step allowed to fail without stopping the job (`|| true`), so failures are recorded;
//   4. the author of the change ($CHANGE_AUTHOR on a pull request build; otherwise name who triggers it);
//   5. .harness/GATE.md archived whatever the verdict.
pipeline {
  agent any
  environment {
    // Where the CLI is: the path for the copilot install target. Installed with another --target? Use its folder.
    HARNESS = 'node .github/skills/test-harness/scripts/harness.mjs'
    SEED = '20261207'
  }
  stages {
    stage('gate') {
      steps {
        sh 'git clean -fdx'
        sh 'pip install pytest hypothesis   # or: pip install -r <your requirements file>'
        sh '''
          set -e
          REPORTS="$(mktemp -d)"
          pytest --junitxml="$REPORTS/pytest.xml" --hypothesis-seed=$SEED || true
          test -s "$REPORTS/pytest.xml"
          $HARNESS record --format junit --file "$REPORTS/pytest.xml" --seed $SEED --tool pytest --author "${CHANGE_AUTHOR:-unknown}"
        '''
        // Records a test run cannot make (a person's judgement, a review, a fail-first record, a waiver, a quarantine's flake evidence) are read from the committed .harness/attested.jsonl: references/09-ci-and-agents.md, Records that travel.
        sh '$HARNESS lock --check'   // needs .harness/lock.json: run `harness lock` once and commit it
        sh '$HARNESS gate'           // never pass --rev or --as-of here
      }
    }
  }
  post {
    always {
      archiveArtifacts artifacts: '.harness/GATE.md, .harness/gate.json', allowEmptyArchive: true
    }
  }
}
