import os
import sys
import tempfile
import unittest
from pathlib import Path

# Ensure backend package is importable and isolated test DB is used
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["FINORA_DATABASE_URL"] = f"sqlite:///{Path(_tmp_db.name).as_posix()}"
os.environ["FINORA_JWT_SECRET"] = "test-secret-key-for-finora-suite"

from fastapi.testclient import TestClient  # noqa: E402
from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.security import hash_password, verify_password  # noqa: E402


class TestFinoraEndToEnd(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        Base.metadata.drop_all(bind=engine)
        Base.metadata.create_all(bind=engine)
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls):
        engine.dispose()
        try:
            os.unlink(_tmp_db.name)
        except OSError:
            pass

    def _signup_and_headers(self, username: str, email: str) -> dict:
        res = self.client.post(
            "/api/auth/signup",
            json={
                "full_name": f"User {username}",
                "email": email,
                "username": username,
                "password": "Password123",
                "confirm_password": "Password123",
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        token = res.json()["access_token"]
        return {"Authorization": f"Bearer {token}"}

    def test_01_password_hashing_and_auth_protection(self):
        hashed = hash_password("SecurePass99")
        self.assertNotEqual(hashed, "SecurePass99")
        self.assertTrue(verify_password("SecurePass99", hashed))
        self.assertFalse(verify_password("WrongPass", hashed))

        # Protected endpoints reject unauthenticated requests
        for endpoint in (
            "/api/auth/me",
            "/api/transactions",
            "/api/dashboard/overview",
            "/api/digital-twin/profile",
        ):
            r = self.client.get(endpoint)
            self.assertEqual(r.status_code, 401, f"Expected 401 on {endpoint}")

        # Forgot password discloses SMTP unconfigured honestly
        fp = self.client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})
        self.assertEqual(fp.status_code, 200)
        self.assertFalse(fp.json()["email_sent"])
        self.assertFalse(fp.json()["smtp_configured"])

    def test_02_signup_login_logout_and_isolation(self):
        headers_a = self._signup_and_headers("alice_fin", "alice@example.com")
        headers_b = self._signup_and_headers("bob_fin", "bob@example.com")

        # User A imports the real starter dataset (386 rows, 8 exact duplicates -> 378 unique)
        imp = self.client.post("/api/transactions/import-starter", headers=headers_a)
        self.assertEqual(imp.status_code, 200, imp.text)
        body = imp.json()
        self.assertEqual(body["total_rows"], 386)
        self.assertEqual(body["imported_rows"], 378)
        self.assertEqual(body["duplicate_rows_skipped"], 8)

        # User B must see 0 transactions (strict data isolation)
        tx_b = self.client.get("/api/transactions", headers=headers_b)
        self.assertEqual(tx_b.status_code, 200)
        self.assertEqual(tx_b.json()["total"], 0)

        ov_b = self.client.get("/api/dashboard/overview", headers=headers_b)
        self.assertFalse(ov_b.json()["has_data"])

        # User B cannot update or delete User A's transaction
        tx_a = self.client.get("/api/transactions?page_size=5", headers=headers_a).json()["items"]
        first_id = tx_a[0]["id"]
        forbid_put = self.client.put(f"/api/transactions/{first_id}", json={"category": "Food"}, headers=headers_b)
        self.assertEqual(forbid_put.status_code, 404)
        forbid_del = self.client.delete(f"/api/transactions/{first_id}", headers=headers_b)
        self.assertEqual(forbid_del.status_code, 404)

        # Logout revokes token
        out = self.client.post("/api/auth/logout", headers=headers_b)
        self.assertEqual(out.status_code, 200)
        after_out = self.client.get("/api/auth/me", headers=headers_b)
        self.assertEqual(after_out.status_code, 401)

    def test_03_csv_validation_and_duplicate_detection(self):
        headers = self._signup_and_headers("csv_tester", "csv@example.com")
        csv_content = (
            "date,time,direction,description,amount_inr,category,source\n"
            "2026-08-01,09:00 AM,income,Salary credit,25000,Income,Bank\n"
            "2026-08-02,01:00 PM,expense,Swiggy,450,Uncategorized,GPay\n"
            "2026-08-02,01:00 PM,expense,Swiggy,450,Uncategorized,GPay\n"
            "bad-date,02:00 PM,expense,Broken,-100,Uncategorized,GPay\n"
        ).encode("utf-8")

        prev = self.client.post(
            "/api/transactions/import/preview",
            files={"file": ("sample.csv", csv_content, "text/csv")},
            headers=headers,
        )
        self.assertEqual(prev.status_code, 200, prev.text)
        pj = prev.json()
        self.assertEqual(pj["valid_new_rows"], 2)
        self.assertEqual(pj["duplicate_rows_detected"], 1)
        self.assertEqual(pj["invalid_rows_detected"], 1)

        imp = self.client.post(
            "/api/transactions/import",
            files={"file": ("sample.csv", csv_content, "text/csv")},
            headers=headers,
        )
        self.assertEqual(imp.status_code, 200)
        self.assertEqual(imp.json()["imported_rows"], 2)

        # Verify Swiggy got categorized as Food automatically
        txs = self.client.get("/api/transactions", headers=headers).json()["items"]
        swiggy = [t for t in txs if t["description"] == "Swiggy"][0]
        self.assertEqual(swiggy["category"], "Food")

        # User category correction persists
        upd = self.client.put(f"/api/transactions/{swiggy['id']}", json={"category": "Entertainment"}, headers=headers)
        self.assertEqual(upd.status_code, 200)
        self.assertTrue(upd.json()["user_corrected"])

    def test_04_analytics_ml_twin_simulation_stress_decision_recovery_chat(self):
        # Log in as alice_fin who holds the real 378-row dataset
        login_res = self.client.post("/api/auth/login", json={"identifier": "alice_fin", "password": "Password123"})
        self.assertEqual(login_res.status_code, 200)
        headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

        # Dashboard overview, charts, health score
        ov = self.client.get("/api/dashboard/overview", headers=headers).json()
        self.assertTrue(ov["has_data"])
        self.assertGreater(ov["total_income"], 0)
        self.assertGreater(ov["total_expenses"], 0)

        ch = self.client.get("/api/dashboard/charts", headers=headers).json()
        self.assertGreater(len(ch["income_vs_expense_monthly"]), 0)
        self.assertGreater(len(ch["trajectory"]), 0)

        hs = self.client.get("/api/dashboard/health-score", headers=headers).json()
        self.assertGreaterEqual(hs["score"], 0)
        self.assertLessEqual(hs["score"], 100)

        # Intelligence: anomalies, recurring, stress, insights
        anom = self.client.get("/api/intelligence/anomalies", headers=headers).json()
        self.assertGreater(len(anom["anomalies"]), 0)  # ₹80,525 and ₹25,000 spikes should be flagged

        rec = self.client.get("/api/intelligence/recurring-payments", headers=headers).json()
        self.assertIn("recurring_payments", rec)

        stress = self.client.get("/api/intelligence/financial-stress", headers=headers).json()
        self.assertIn(stress["risk_level"], ("Low", "Moderate", "Elevated", "High"))

        ins = self.client.get("/api/intelligence/insights", headers=headers).json()
        self.assertGreater(len(ins["insights"]), 0)

        # Digital Twin & Forecast
        twin = self.client.get("/api/digital-twin/profile", headers=headers).json()
        self.assertTrue(twin["has_data"])
        fc = self.client.get("/api/digital-twin/forecast?horizon_days=30", headers=headers).json()
        self.assertEqual(len(fc["daily_forecast"]), 30)

        # Simulation Lab
        sim = self.client.post(
            "/api/simulation/run",
            json={"scenario_name": "15d Delay Test", "horizon_days": 30, "salary_delay_days": 15},
            headers=headers,
        ).json()
        self.assertTrue(sim["has_data"])
        self.assertLess(sim["cash_flow_difference"], 0)
        self.assertEqual(len(sim["timeline"]), 30)

        # Stress Chain
        sc = self.client.post("/api/intelligence/stress-chain", json={"scenario_key": "salary_delay_15d"}, headers=headers).json()
        self.assertEqual(len(sc["nodes"]), 8)

        # Decision Intelligence
        dec = self.client.post(
            "/api/decision/analyze",
            json={"decision_type": "purchase_affordability", "purchase_amount": 5000, "horizon_days": 30},
            headers=headers,
        ).json()
        self.assertEqual(len(dec["options"]), 3)

        # Recovery Intelligence
        rp = self.client.post("/api/recovery/generate", json={"focus_goal": "Build buffer"}, headers=headers).json()
        self.assertTrue(rp["has_data"])
        self.assertEqual(len(rp["roadmap"]), 4)
        tog = self.client.post(f"/api/recovery/plan/{rp['plan_id']}/toggle-week/0", headers=headers).json()
        self.assertEqual(tog["progress_percent"], 25.0)

        # AI Assistant
        chat = self.client.post(
            "/api/assistant/query",
            json={"query": "Predict my next 30 days"},
            headers=headers,
        ).json()
        self.assertIn("30-Day", chat["answer"])

    def test_05_categorizer_eval_profile_and_health_check(self):
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()["status"], "ok")

        login_res = self.client.post("/api/auth/login", json={"identifier": "alice_fin", "password": "Password123"})
        headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

        cat_stat = self.client.get("/api/transactions/categorizer-status", headers=headers).json()
        self.assertEqual(cat_stat["status"], "trained")
        self.assertGreaterEqual(cat_stat["labeled_sample_count"], 15)
        self.assertIsNotNone(cat_stat["accuracy"])

        prof = self.client.put(
            "/api/auth/profile",
            json={
                "declared_monthly_income": 25000,
                "declared_emergency_reserve": 15000,
                "salary_day_of_month": 1,
            },
            headers=headers,
        )
        self.assertEqual(prof.status_code, 200)
        self.assertEqual(prof.json()["profile"]["declared_monthly_income"], 25000)

    def test_06_dataset_management_delete_and_replace(self):
        headers_owner = self._signup_and_headers("ds_owner", "ds_owner@example.com")
        headers_other = self._signup_and_headers("ds_other", "ds_other@example.com")

        csv_a = (
            "date,time,direction,description,amount_inr,category,source\n"
            "2026-09-01,09:00 AM,income,Salary,30000,Income,Bank A\n"
            "2026-09-02,01:00 PM,expense,Swiggy,500,Uncategorized,Bank A\n"
        ).encode("utf-8")
        csv_b = (
            "date,time,direction,description,amount_inr,category,source\n"
            "2026-10-01,10:00 AM,income,Freelance,12000,Income,Wallet B\n"
            "2026-10-02,04:00 PM,expense,AirtelPrepaid,600,Uncategorized,Wallet B\n"
            "2026-10-03,08:00 PM,expense,FlipkartPayments,1400,Uncategorized,Wallet B\n"
        ).encode("utf-8")

        imp_a = self.client.post(
            "/api/transactions/import",
            files={"file": ("bank_a.csv", csv_a, "text/csv")},
            data={"source_label": "Bank A"},
            headers=headers_owner,
        )
        self.assertEqual(imp_a.status_code, 200)
        ds_a_id = imp_a.json()["import_id"]

        imp_b = self.client.post(
            "/api/transactions/import",
            files={"file": ("wallet_b.csv", csv_b, "text/csv")},
            data={"source_label": "Wallet B"},
            headers=headers_owner,
        )
        self.assertEqual(imp_b.status_code, 200)
        ds_b_id = imp_b.json()["import_id"]

        # List datasets
        listed = self.client.get("/api/datasets", headers=headers_owner).json()["datasets"]
        self.assertEqual(len(listed), 2)

        # Cross-user ownership enforcement
        self.assertEqual(self.client.get(f"/api/datasets/{ds_a_id}", headers=headers_other).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/datasets/{ds_a_id}", headers=headers_other).status_code, 404)

        # View Dataset A details
        detail_a = self.client.get(f"/api/datasets/{ds_a_id}", headers=headers_owner)
        self.assertEqual(detail_a.status_code, 200)
        self.assertEqual(detail_a.json()["dataset"]["transaction_count"], 2)
        self.assertEqual(detail_a.json()["dataset"]["total_income"], 30000.0)
        self.assertEqual(detail_a.json()["dataset"]["total_expenses"], 500.0)

        # Replace Dataset B with updated CSV (including 1 duplicate vs Dataset A to verify cross-dataset dedup,
        # and 1 row overlapping old Dataset B to verify self-overlap is allowed on replace)
        csv_b_v2 = (
            "date,time,direction,description,amount_inr,category,source\n"
            "2026-09-01,09:00 AM,income,Salary,30000,Income,Bank A\n"
            "2026-10-01,10:00 AM,income,Freelance,15000,Income,Wallet B v2\n"
            "2026-10-02,04:00 PM,expense,AirtelPrepaid,600,Uncategorized,Wallet B v2\n"
            "2026-10-04,09:00 PM,expense,ixigo,2200,Uncategorized,Wallet B v2\n"
        ).encode("utf-8")

        rep_prev = self.client.post(
            f"/api/datasets/{ds_b_id}/replace/preview",
            files={"file": ("wallet_b_v2.csv", csv_b_v2, "text/csv")},
            headers=headers_owner,
        )
        self.assertEqual(rep_prev.status_code, 200, rep_prev.text)
        self.assertEqual(rep_prev.json()["valid_new_rows"], 3)
        self.assertEqual(rep_prev.json()["duplicate_rows_detected"], 1)  # Salary row from Dataset A skipped

        rep_exec = self.client.post(
            f"/api/datasets/{ds_b_id}/replace",
            files={"file": ("wallet_b_v2.csv", csv_b_v2, "text/csv")},
            data={"source_label": "Wallet B v2"},
            headers=headers_owner,
        )
        self.assertEqual(rep_exec.status_code, 200, rep_exec.text)
        self.assertEqual(rep_exec.json()["imported_rows"], 3)
        self.assertEqual(rep_exec.json()["dataset"]["total_income"], 15000.0)
        self.assertEqual(rep_exec.json()["dataset"]["total_expenses"], 2800.0)

        # Delete Dataset A -> Dataset B remains untouched, user profile intact, starter CSV file intact
        del_a = self.client.delete(f"/api/datasets/{ds_a_id}", headers=headers_owner)
        self.assertEqual(del_a.status_code, 200, del_a.text)
        self.assertEqual(del_a.json()["deleted_transactions_count"], 2)
        self.assertEqual(del_a.json()["remaining_transactions_count"], 3)
        self.assertEqual(del_a.json()["updated_overview"]["total_income"], 15000.0)
        self.assertEqual(del_a.json()["updated_overview"]["total_expenses"], 2800.0)

        # User profile still accessible
        self.assertEqual(self.client.get("/api/auth/me", headers=headers_owner).status_code, 200)
        # Starter CSV file on disk was NOT deleted
        self.assertTrue((BACKEND_DIR.parent / "data" / "finora_bank_statement_dataset.csv").exists())

        # Delete remaining Dataset B -> clean empty state
        del_b = self.client.delete(f"/api/datasets/{ds_b_id}", headers=headers_owner)
        self.assertEqual(del_b.status_code, 200)
        self.assertEqual(del_b.json()["remaining_transactions_count"], 0)
        self.assertFalse(del_b.json()["updated_overview"]["has_data"])
        self.assertEqual(self.client.get("/api/datasets", headers=headers_owner).json()["datasets"], [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
