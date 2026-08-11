require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// API Endpoint to trigger SNS Workflow
app.post('/api/workflows/demand-forecast', async (req, res) => {
    try {
        const webhookUrl = process.env.DEMAND_FORECAST_WORKFLOW_WEBHOOK_URL;
        
        if (!webhookUrl) {
            console.error("Missing DEMAND_FORECAST_WORKFLOW_WEBHOOK_URL in environment variables.");
            return res.status(500).json({ success: false, message: "Server misconfiguration: Webhook URL missing" });
        }

        console.log("Triggering SNS Webhook:", webhookUrl);
        
        // Pass any optional payload if necessary. For now we trigger without body or forward body.
        const snsResponse = await axios.post(webhookUrl, req.body, {
            headers: {
                'Content-Type': 'application/json'
            }
        });

        // The SNS Workflow should return a structured JSON matching the expected structure.
        const responseData = snsResponse.data;
        
        // Let's ensure it looks somewhat like what the frontend expects.
        // It could be wrapped in some object. Let's send exactly what we got or standard wrap.
        res.status(200).json({
            success: true,
            workflow: "Demand_Forecast_And_Inventory_Analysis",
            data: responseData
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
// API Endpoint to trigger SNS Workflow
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
    res.json({ status: "OK", supabase_url_configured: !!process.env.SUPABASE_URL });
});

app.listen(PORT, () => {
    console.log(`Backend server running on http://localhost:${PORT}`);
});
