const express = require("express");
const cors = require("cors");
const fetch = require("node-fetch");

const app = express();
app.use(cors());
app.use(express.json());

let allCountries = [];

// 🌍 Load countries
async function loadCountries() {
  try {
    const res = await fetch("https://api.worldbank.org/v2/country?format=json&per_page=500");
    const json = await res.json();

    if (json?.[1]) {
      allCountries = json[1].map(c => ({
        name: c.name,
        iso2Code: c.iso2Code,
        altNames: [
          c.name.toLowerCase(),
          c.name.replace("Republic of","").replace("Democratic","").trim().toLowerCase(),
          ...(c.name === "Korea, Rep." ? ["south korea"] : []),
          ...(c.name === "Korea, Dem. People’s Rep." ? ["north korea"] : []),
          ...(c.name === "United States" ? ["usa", "us"] : []),
          ...(c.name === "United Kingdom" ? ["uk", "britain"] : []),
          ...(c.name === "Russian Federation" ? ["russia"] : []),
          ...(c.name === "Viet Nam" ? ["vietnam"] : []),
        ]
      }));

      console.log("✅ Loaded countries:", allCountries.length);
    }
  } catch (err) {
    console.error("❌ Error loading countries:", err);
  }
}
loadCountries();

// 🔎 AUTOCOMPLETE
app.get("/countries", (req, res) => {
  const q = (req.query.q || "").trim().toLowerCase();

  const filtered = allCountries
    .filter(c => c.altNames.some(n => n.startsWith(q)))
    .slice(0, 10)
    .map(c => ({ display: c.name }));

  res.json(filtered);
});

// 🌍 COUNTRY DATA
app.get("/country/:name", async (req, res) => {
  const query = req.params.name.toLowerCase();

  const country = allCountries.find(c =>
    c.altNames.includes(query)
  );

  if (!country) {
    return res.status(404).json({ error: "Country not found" });
  }

  const code = country.iso2Code;

  try {
    const indicators = {
      population: "SP.POP.TOTL",
      gdp: "NY.GDP.MKTP.CD",
      exports: "NE.EXP.GNFS.CD",
      imports: "NE.IMP.GNFS.CD"
    };

    const fetchIndicator = async (indicator) => {
      const res = await fetch(
        `https://api.worldbank.org/v2/country/${code}/indicator/${indicator}?format=json&per_page=20`
      );
      const json = await res.json();

      return (json[1] || [])
        .filter(d => d.value != null)
        .slice(0, 8)
        .map(d => ({
          year: d.date,
          value: d.value
        }));
    };

    const [popData, gdpData, expData, impData] = await Promise.all([
      fetchIndicator(indicators.population),
      fetchIndicator(indicators.gdp),
      fetchIndicator(indicators.exports),
      fetchIndicator(indicators.imports)
    ]);

    const latestPopulation = popData[0]?.value
      ? `${(popData[0].value / 1e6).toFixed(1)}M`
      : "N/A";

    const latestGDP = gdpData[0]?.value
      ? `${(gdpData[0].value / 1e12).toFixed(2)}T USD`
      : "N/A";

    const latestExports = expData[0]?.value
      ? `${(expData[0].value / 1e9).toFixed(1)}B USD`
      : "N/A";

    const latestImports = impData[0]?.value
      ? `${(impData[0].value / 1e9).toFixed(1)}B USD`
      : "N/A";

    const tradeBalance =
      expData[0]?.value != null && impData[0]?.value != null
        ? `${((expData[0].value - impData[0].value) / 1e9).toFixed(1)}B USD`
        : "N/A";

    // 🌐 DIGITALIZATION (unchanged logic)
    const indicatorsDigital = {
      internet: "IT.NET.USER.ZS",
      mobile: "IT.CEL.SETS.P2",
      broadband: "IT.NET.BBND.P2"
    };

    const [internetData, mobileData, broadbandData] = await Promise.all([
      fetchIndicator(indicatorsDigital.internet),
      fetchIndicator(indicatorsDigital.mobile),
      fetchIndicator(indicatorsDigital.broadband)
    ]);

    let digitalization = internetData.map((d, i) => {
      const internet = internetData[i]?.value || 0;
      const mobile = mobileData[i]?.value || 0;
      const broadband = broadbandData[i]?.value || 0;

      return {
        year: d.year,
        value: parseFloat(((internet + mobile + broadband) / 3).toFixed(1))
      };
    });

    res.json({
      country: country.name,
      latest: {
        population: latestPopulation,
        gdp: latestGDP,
        exports: latestExports,
        imports: latestImports,
        tradeBalance,
        latestYear: gdpData[0]?.year || "N/A" // ✅ FIXED
      },
      history: {
        gdp: gdpData,
        exports: expData,
        imports: impData,
        digitalization
      }
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.toString() });
  }
});

// 🚀 START SERVER
const PORT = 3000;
app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});