# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
from genlayer import *
import json
import re

SOURCE = "https://www.postoffice.co.uk/mail/royalmail-uk-1st-class-delivery"


def require(ok, error):
    if not ok:
        raise gl.vm.UserError(error)


def packed(data):
    return json.dumps(data, sort_keys=True)


def centimetres(value):
    whole, _, decimal = value.partition(".")
    return int(whole) * 10 + int(decimal or "0")


def format_limits(html):
    pattern = (r"length:\s*(\d{1,3}(?:\.\d)?)\s*cm\s*width:\s*(\d{1,3}(?:\.\d)?)\s*cm\s*"
               r"thickness up to and including:\s*(\d{1,3}(?:\.\d)?)\s*cm\s*weight:\s*(\d{1,4})\s*g\b")
    sections = re.split(r"<h2\b[^>]*>(.*?)</h2\s*>", html, flags=re.I | re.S)
    result = {}
    for name in ("LETTER", "LARGE_LETTER"):
        matches = set()
        for i in range(1, len(sections), 2):
            title = re.sub(r"<[^>]+>", "", sections[i]).strip().upper()
            if title.replace(" ", "_") != name:
                continue
            text = re.sub(r"<[^>]+>|&nbsp;|&#160;", " ", sections[i + 1])
            text = " ".join(text.split()).lower()
            matches.update(re.findall(pattern, text))
        require(len(matches) == 1, "SOURCE_FORMAT_UNAVAILABLE")
        length, width, depth, mass = next(iter(matches))
        limits = [centimetres(length), centimetres(width), centimetres(depth), int(mass)]
        require(all(0 < n <= 10000 for n in limits) and limits[0] >= limits[1] >= limits[2],
                "SOURCE_LIMITS_INVALID")
        result[name] = limits
    require(all(a <= b for a, b in zip(result["LETTER"], result["LARGE_LETTER"])),
            "SOURCE_LIMITS_INVALID")
    return result


def decision(actual, limits):
    return [label for label, value, cap in zip(("length", "width", "depth", "mass"), actual, limits)
            if value > cap]


class RedGauge(gl.Contract):
    consignments: TreeMap[str, str]

    def __init__(self):
        self.consignments = TreeMap[str, str]()

    def _key(self, packer, ref):
        require(0 < len(ref) <= 48 and all(c in "abcdefghijklmnopqrstuvwxyz0123456789-" for c in ref),
                "BAD_REFERENCE")
        return str(Address(packer)).lower() + ":" + ref

    @gl.public.write
    def lodge(self, ref: str, dispatcher: str, tier: str, length: int, width: int,
              depth: int, grams: int) -> None:
        packer = str(gl.message.sender_address).lower()
        dispatcher = str(Address(dispatcher)).lower()
        require(dispatcher != packer, "SEPARATE_DISPATCHER_REQUIRED")
        key = self._key(packer, ref)
        require(key not in self.consignments, "REFERENCE_USED")
        require(tier in ("LETTER", "LARGE_LETTER") and
                all(0 < v <= 10000 for v in (length, width, depth, grams)) and length >= width >= depth,
                "INVALID_MEASUREMENTS")
        self.consignments[key] = packed({"reference": ref, "packer": packer, "dispatcher": dispatcher,
                                         "tier": tier, "actual": [length, width, depth, grams],
                                         "state": "LODGED"})

    @gl.public.write
    def gauge(self, packer: str, ref: str) -> None:
        key = self._key(packer, ref)
        row = json.loads(self.consignments.get(key, "{}"))
        require(row.get("dispatcher") == str(gl.message.sender_address).lower(), "DISPATCHER_REQUIRED")
        require(row["state"] == "LODGED", "NOT_LODGED")

        def observe():
            response = gl.nondet.web.get(SOURCE)
            require(response.status == 200, "SOURCE_UNAVAILABLE")
            return packed(format_limits(response.body.decode("utf-8")))

        def validate(leader):
            try:
                return isinstance(leader, gl.vm.Return) and leader.calldata == observe()
            except Exception:
                return False

        limits = json.loads(gl.vm.run_nondet_unsafe(observe, validate))
        flags = decision(row["actual"], limits[row["tier"]])
        row.update({"source": SOURCE, "limits": limits, "exceeded": flags,
                    "state": "HELD" if flags else "CLEARED"})
        self.consignments[key] = packed(row)

    @gl.public.write
    def dispatch(self, packer: str, ref: str) -> None:
        key = self._key(packer, ref)
        row = json.loads(self.consignments.get(key, "{}"))
        require(row.get("dispatcher") == str(gl.message.sender_address).lower(), "DISPATCHER_REQUIRED")
        require(row["state"] == "CLEARED", "NOT_CLEARED")
        row["state"] = "DISPATCHED"
        self.consignments[key] = packed(row)

    @gl.public.view
    def get_consignment(self, packer: str, ref: str) -> str:
        return self.consignments.get(self._key(packer, ref), "")
