const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const IBM_API_KEY = "eys7_ZBMltxg3g6BV1QJs1LlQjrl0EdqQq6Qrkl06oqu";
const IBM_URL = "https://eu-de.ml.cloud.ibm.com/ml/v1/text/chat?version=2023-05-29";
const PROJECT_ID = "90c777b2-09cc-43bc-8a85-9c0c6292786a";
const MODEL_ID = "ibm/granite-4-h-small";

let cachedToken = null;
let tokenExpiry = 0;

async function getIBMToken() {
  if (cachedToken && Date.now() < tokenExpiry) return cachedToken;

  const response = await fetch("https://iam.cloud.ibm.com/identity/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ibm:params:oauth:grant-type:apikey",
      apikey: IBM_API_KEY,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`IBM IAM token error: ${err}`);
  }

  const data = await response.json();
  cachedToken = data.access_token;
  tokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
  return cachedToken;
}

app.post("/api/generate-recipe", async (req, res) => {
  const { ingredients, cuisine, dietary, servings, mealType } = req.body;

  if (!ingredients || ingredients.trim() === "") {
    return res.status(400).json({ error: "Ingredients are required." });
  }

  const prompt = buildPrompt({ ingredients, cuisine, dietary, servings, mealType });

  try {
    const token = await getIBMToken();

    const response = await fetch(IBM_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        model_id: MODEL_ID,
        project_id: PROJECT_ID,
        messages: [
          {
            role: "system",
            content:
              "You are a professional chef and recipe expert. Generate detailed, well-structured recipes with clear instructions, ingredient quantities, cooking times, and helpful tips. Format your response with clear sections: Recipe Name, Description, Ingredients (with quantities), Instructions (numbered steps), Cooking Tips, and Nutritional Info.",
          },
          { role: "user", content: prompt },
        ],
        parameters: {
          max_new_tokens: 1200,
          temperature: 0.7,
        },
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`IBM API error ${response.status}: ${err}`);
    }

    const data = await response.json();
    const recipe = data.choices?.[0]?.message?.content || "No recipe generated.";
    res.json({ recipe });
  } catch (err) {
    console.error("Error generating recipe:", err.message);
    res.status(500).json({ error: err.message });
  }
});

function buildPrompt({ ingredients, cuisine, dietary, servings, mealType }) {
  let prompt = `Create a detailed recipe using these ingredients: ${ingredients}.`;
  if (mealType) prompt += ` Meal type: ${mealType}.`;
  if (cuisine) prompt += ` Cuisine style: ${cuisine}.`;
  if (dietary) prompt += ` Dietary requirements: ${dietary}.`;
  if (servings) prompt += ` Serves: ${servings} people.`;
  prompt += " Include ingredient quantities, step-by-step instructions, cooking time, and helpful tips.";
  return prompt;
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Recipe Generator running at http://localhost:${PORT}`));
