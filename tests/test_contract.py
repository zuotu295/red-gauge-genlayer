import importlib.util
import json
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
import unittest


class ContractError(Exception):
    pass


class Returned:
    def __init__(self, value):
        self.calldata = value


class VM:
    UserError = ContractError
    Return = Returned

    @staticmethod
    def run_nondet_unsafe(observe, validate):
        result = observe()
        if not validate(Returned(result)):
            raise ContractError("CONSENSUS_DISAGREEMENT")
        return result


def load(name):
    stub = ModuleType("genlayer")
    stub.gl = SimpleNamespace(
        Contract=object, vm=VM, message=SimpleNamespace(sender_address="editor"),
        public=SimpleNamespace(write=lambda fn: fn, view=lambda fn: fn),
        nondet=SimpleNamespace(),
    )
    stub.Address = str
    stub.TreeMap = dict
    path = Path(__file__).resolve().parents[1] / "contracts" / (name + ".py")
    spec = importlib.util.spec_from_file_location(name, path)
    contract = importlib.util.module_from_spec(spec)
    original = sys.modules.get("genlayer")
    sys.modules["genlayer"] = stub
    try:
        spec.loader.exec_module(contract)
    finally:
        if original is None:
            del sys.modules["genlayer"]
        else:
            sys.modules["genlayer"] = original
    return contract


EXAMPLE = """
<h2>Letter</h2>Length: 24cm Width: 16.5cm Thickness up to and including: 0.5cm Weight: 100g
<h2>Large letter</h2>Length: 35.3cm Width: 25cm Thickness up to and including: 2.5cm Weight: 750g
"""


class RedGaugeTest(unittest.TestCase):
    def setUp(self):
        self.module = load("red_gauge")
        self.gl = self.module.gl
        self.gl.nondet.web = SimpleNamespace(get=lambda *args: SimpleNamespace(status=200, body=EXAMPLE.encode()))
        self.contract = self.module.RedGauge()

    def open(self, depth=5):
        self.contract.lodge("piece", "dispatcher", "LETTER", 240, 165, depth, 100)

    def row(self):
        return json.loads(self.contract.get_consignment("editor", "piece"))

    def test_exact_rules_and_conflicting_source(self):
        self.assertEqual(self.module.format_limits(EXAMPLE), {
            "LETTER": [240, 165, 5, 100], "LARGE_LETTER": [353, 250, 25, 750],
        })
        with self.assertRaisesRegex(ContractError, "SOURCE_FORMAT_UNAVAILABLE"):
            self.module.format_limits(EXAMPLE + EXAMPLE.replace("24cm", "24.1cm"))

    def test_boundary_release_and_replay(self):
        self.open()
        with self.assertRaisesRegex(ContractError, "REFERENCE_USED"):
            self.open()
        with self.assertRaisesRegex(ContractError, "DISPATCHER_REQUIRED"):
            self.contract.gauge("editor", "piece")
        self.gl.message.sender_address = "dispatcher"
        self.contract.gauge("editor", "piece")
        self.assertEqual(self.row()["state"], "CLEARED")
        self.contract.dispatch("editor", "piece")
        self.assertEqual(self.row()["state"], "DISPATCHED")
        with self.assertRaisesRegex(ContractError, "NOT_CLEARED"):
            self.contract.dispatch("editor", "piece")

    def test_depth_failure_blocks_release(self):
        self.open(6)
        self.gl.message.sender_address = "dispatcher"
        self.contract.gauge("editor", "piece")
        self.assertEqual(self.row()["state"], "HELD")
        self.assertEqual(self.row()["exceeded"], ["depth"])
        with self.assertRaisesRegex(ContractError, "NOT_CLEARED"):
            self.contract.dispatch("editor", "piece")

    def test_source_failure_and_differing_limits_preserve_lodged(self):
        self.open()
        self.gl.message.sender_address = "dispatcher"
        self.gl.nondet.web.get = lambda *args: SimpleNamespace(status=503, body=b"")
        with self.assertRaisesRegex(ContractError, "SOURCE_UNAVAILABLE"):
            self.contract.gauge("editor", "piece")
        examples = iter([EXAMPLE, EXAMPLE.replace("24cm", "24.1cm")])
        self.gl.nondet.web.get = lambda *args: SimpleNamespace(status=200, body=next(examples).encode())
        with self.assertRaisesRegex(ContractError, "CONSENSUS_DISAGREEMENT"):
            self.contract.gauge("editor", "piece")
        self.assertEqual(self.row()["state"], "LODGED")
