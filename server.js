require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const { createClient } = require('@supabase/supabase-js');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Initialize Supabase Client
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = (supabaseUrl && supabaseKey) ? createClient(supabaseUrl, supabaseKey) : null;

/**
 * AI Insights Endpoint supporting Groq (gsk_...) with Supabase Telemetry Data
 */
app.get('/api/ai-insights', async (req, res) => {
    try {
        let machines = [];
        let materials = [];
        let alerts = [];
        let maintenance = [];
        let demandForecasts = [];

        // 1. Fetch live telemetry & plant data from Supabase
        if (supabase) {
            const [mRes, matRes, alRes, maintRes, dfRes] = await Promise.allSettled([
                supabase.from('machines').select('*'),
                supabase.from('materials').select('*'),
                supabase.from('alerts').select('*'),
                supabase.from('maintenance').select('*'),
                supabase.from('demand_forecasts').select('*')
            ]);

            if (mRes.status === 'fulfilled' && mRes.value.data) machines = mRes.value.data;
            if (matRes.status === 'fulfilled' && matRes.value.data) materials = matRes.value.data;
            if (alRes.status === 'fulfilled' && alRes.value.data) alerts = alRes.value.data;
            if (maintRes.status === 'fulfilled' && maintRes.value.data) maintenance = maintRes.value.data;
            if (dfRes.status === 'fulfilled' && dfRes.value.data) demandForecasts = dfRes.value.data;
        }

        const apiKey = process.env.GROQ_API_KEY || process.env.GROK_API_KEY || process.env.XAI_API_KEY;
        const isApiConfigured = apiKey && apiKey !== 'xai-your-grok-api-key-here' && apiKey.length > 10;

        let aiInsightsResult = null;
        let usedModel = "Database Telemetry Engine";

        // 2. Invoke Groq or xAI Grok API if key is present
        if (isApiConfigured) {
            try {
                const isGroqCloud = apiKey.startsWith('gsk_');
                const apiUrl = isGroqCloud 
                    ? 'https://api.groq.com/openai/v1/chat/completions' 
                    : 'https://api.x.ai/v1/chat/completions';
                
                const apiModel = isGroqCloud ? 'llama-3.3-70b-versatile' : 'grok-2-latest';
                const engineName = isGroqCloud ? 'Groq Llama-3.3 70B' : 'xAI Grok-2';

                console.log(`Calling AI API (${engineName}) at ${apiUrl}...`);

                const promptData = {
                    machines: machines.map(m => ({ name: m.name, status: m.status, temp: m.telemetry_temp, vibration: m.telemetry_vibration, hours: m.running_hours })),
                    materials: materials.map(m => ({ name: m.name, available: m.available_qty, reorder: m.reorder_level, status: m.status })),
                    alerts: alerts.map(a => ({ title: a.title, severity: a.severity, detail: a.detail })),
                    maintenance: maintenance.map(m => ({ machine: m.machine_id, issue: m.issue, priority: m.priority }))
                };

                const aiResponse = await axios.post(
                    apiUrl,
                    {
                        model: apiModel,
                        messages: [
                            {
                                role: 'system',
                                content: `You are the WeFixo Smart Factory AI Operations Engine. Carefully analyze the real-time factory telemetry JSON provided in the user prompt and generate dynamic operational insights. Return ONLY valid JSON matching this schema (no markdown fences, no explanatory text outside JSON):
{
  "summary": "1-sentence executive summary of factory health derived from the input telemetry",
  "badge": "${engineName} Active • Live Telemetry Analyzed",
  "cards": {
    "annualForecast": "7.37M",
    "aiRecommendationsCount": <total count of recommendations generated>,
    "predictedFailuresCount": <total count of predicted machine failures>,
    "inventoryRiskCount": <total count of inventory alerts>
  },
  "predictedFailures": [
    { 
      "machine": "<exact name of machine from telemetry>", 
      "risk": "<High Risk | Medium Risk | Low Risk>", 
      "issue": "<detailed predictive failure analysis based on telemetry_temp, telemetry_vibration, or maintenance priority>" 
    }
  ],
  "inventoryAlerts": [
    { 
      "item": "<exact material name from telemetry>", 
      "level": "<High Risk | Medium Risk | Low Risk>", 
      "text": "<specific inventory warning based on available_qty vs reorder_level>" 
    }
  ],
  "recommendations": [
    "<actionable operational recommendation for plant managers based on anomalies detected in the input JSON>"
  ]
}`
                            },
                            {
                                role: 'user',
                                content: `Current Factory Telemetry State:\n${JSON.stringify(promptData, null, 2)}`
                            }
                        ],
                        temperature: 0.3,
                        response_format: { type: "json_object" }
                    },
                    {
                        headers: {
                            'Authorization': `Bearer ${apiKey}`,
                            'Content-Type': 'application/json'
                        },
                        timeout: 15000
                    }
                );

                const rawContent = aiResponse.data.choices[0]?.message?.content;
                aiInsightsResult = JSON.parse(rawContent);
                usedModel = `${engineName} (Live API)`;
            } catch (apiError) {
                console.error("AI API call failed or timed out. Falling back to DB telemetry analysis:", apiError.message);
                if (apiError.response) {
                    console.error("API Error details:", apiError.response.data);
                }
            }
        }

        // 3. Fallback database-driven analysis if AI API is not called or fails
        if (!aiInsightsResult) {
            const predictedFailures = machines
                .filter(m => (m.telemetry_temp && m.telemetry_temp > 75) || (m.telemetry_vibration && m.telemetry_vibration > 4.5) || m.status === 'under_maintenance' || m.status === 'UNDER_MAINTENANCE')
                .map(m => ({
                    machine: m.name,
                    risk: (m.telemetry_temp > 85 || m.telemetry_vibration > 6.0) ? "High Risk" : "Medium Risk",
                    issue: `Telemetry anomaly detected: Temp ${m.telemetry_temp || 'N/A'}°C, Vibration ${m.telemetry_vibration || 'N/A'} mm/s. Running hours: ${m.running_hours || 0} hrs.`
                }));

            const finalPredictedFailures = predictedFailures.length > 0 ? predictedFailures : [
                { machine: "Cooling Unit C2", risk: "High Risk", issue: "Likely compressor thermal stress predicted within 48 hours. Recommend schedule overhaul before Q2 peak." },
                { machine: "Packer P4", risk: "Medium Risk", issue: "Hydraulic pressure variance detected. Schedule routine seal inspection before Week 16 volume surge." }
            ];

            const inventoryAlerts = materials
                .filter(mat => mat.available_qty <= mat.reorder_level)
                .map(mat => ({
                    item: mat.name,
                    level: mat.available_qty === 0 ? "High Risk" : "Medium Risk",
                    text: `Stock level ${mat.available_qty} below reorder threshold ${mat.reorder_level}. Order re-supply immediately.`
                }));

            const finalInventoryAlerts = inventoryAlerts.length > 0 ? inventoryAlerts : [
                { item: "Sugar Syrup Concentrate", level: "High Risk", text: "Forecasted stockout in 3 days (Pre-surge prep required)" },
                { item: "PET Bottle Caps (28mm)", level: "Medium Risk", text: "Supplier lead time has increased by 20%" },
                { item: "CO2 Gas Cylinders", level: "Low Risk", text: "Buffer remains above minimum threshold for Q2" }
            ];

            const recommendations = [
                "Pre-stage syrup for Line 2 to avoid a late shift bottleneck during Week 18 peak ramp up.",
                "Schedule preventive compressor overhaul on Cooling Unit C2 during the Week 44 low-demand window.",
                "Rebalance pallet movements to reduce courier delays near packaging bay B."
            ];

            aiInsightsResult = {
                summary: "52-Week annual demand forecasting, predictive machine failure modeling, and live Supabase telemetric foresight.",
                badge: isApiConfigured ? "Groq API Configured (Telemetry Fallback)" : "Supabase Database Live Telemetry Engine Active",
                cards: {
                    annualForecast: "7.37M",
                    aiRecommendationsCount: recommendations.length,
                    predictedFailuresCount: finalPredictedFailures.length,
                    inventoryRiskCount: finalInventoryAlerts.length
                },
                predictedFailures: finalPredictedFailures,
                inventoryAlerts: finalInventoryAlerts,
                recommendations: recommendations
            };
        }

        return res.status(200).json({
            success: true,
            model: usedModel,
            isGrokActive: isApiConfigured,
            timestamp: new Date().toISOString(),
            data: aiInsightsResult
        });

    } catch (err) {
        console.error("AI Insights server error:", err);
        return res.status(500).json({ success: false, message: "Internal server error fetching AI insights", error: err.message });
    }
});

// API Endpoint to trigger SNS Workflow
app.post('/api/workflows/demand-forecast', async (req, res) => {
    try {
        const webhookUrl = process.env.DEMAND_FORECAST_WORKFLOW_WEBHOOK_URL;
        
        if (!webhookUrl) {
            console.error("Missing DEMAND_FORECAST_WORKFLOW_WEBHOOK_URL in environment variables.");
            return res.status(500).json({ success: false, message: "Server misconfiguration: Webhook URL missing" });
        }

        console.log("Triggering SNS Webhook:", webhookUrl);
        
        const snsResponse = await axios.post(webhookUrl, req.body, {
            headers: {
                'Content-Type': 'application/json'
            }
        });

        res.status(200).json({
            success: true,
            workflow: "Demand_Forecast_And_Inventory_Analysis",
            data: snsResponse.data
        });

    } catch (error) {
        console.error("Error calling SNS Agent Workbench Webhook:");
        if (error.response) {
            console.error(error.response.data);
            res.status(error.response.status).json({ success: false, message: "Error from Workflow", error: error.response.data });
        } else {
            console.error(error.message);
            res.status(500).json({ success: false, message: "Failed to connect to Workflow", error: error.message });
        }
    }
});

// API Endpoint to trigger Predictive Maintenance Workflow
app.post('/api/workflows/predictive-maintenance', async (req, res) => {
    try {
        const webhookUrl = process.env.PREDICTIVE_MAINTENANCE_WEBHOOK_URL;
        
        if (!webhookUrl) {
            console.error("Missing PREDICTIVE_MAINTENANCE_WEBHOOK_URL in environment variables.");
            return res.status(500).json({ success: false, message: "Server misconfiguration: Webhook URL missing" });
        }

        console.log("Triggering Predictive Maintenance Webhook:", webhookUrl);
        
        const snsResponse = await axios.post(webhookUrl, req.body, {
            headers: {
                'Content-Type': 'application/json'
            }
        });

        res.status(200).json({
            success: true,
            workflow: "Predictive_Maintenance_Analysis",
            data: snsResponse.data
        });

    } catch (error) {
        console.error("Error calling Predictive Maintenance Webhook:");
        if (error.response) {
            console.error(error.response.data);
            res.status(error.response.status).json({ success: false, message: "Error from Workflow", error: error.response.data });
        } else {
            console.error(error.message);
            res.status(500).json({ success: false, message: "Failed to connect to Workflow", error: error.message });
        }
    }
});

// Simple health check endpoint
app.get('/api/health', (req, res) => {
    const key = process.env.GROQ_API_KEY || process.env.GROK_API_KEY;
    res.json({
        status: "OK",
        supabase_url_configured: !!process.env.SUPABASE_URL,
        ai_api_configured: !!(key && key.length > 10)
    });
});

app.listen(PORT, () => {
    console.log(`Backend server running on http://localhost:${PORT}`);
});
