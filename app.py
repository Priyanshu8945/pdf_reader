# Import the Flask class from the installed flask package.
# We use it to create our backend web application.
from flask import Flask, request

from google import genai  # Import genai module of Google Gen AI SDK

# Used only to measure how long the Gemini API request takes.
import time

# Import CORS support because our frontend and backend currently
# run on different ports, so the browser treats them as different origins.
from flask_cors import CORS


# Create the Flask application object.
# __name__ tells Flask which Python module is creating the app.
app = Flask(__name__)


# Allow our Live Server frontend to access responses from Flask.
# Frontend: http://127.0.0.1:5500
# Backend:  http://127.0.0.1:5000
CORS(app, origins=["http://127.0.0.1:5500"])


# Register the root URL "/" with the function immediately below.
# A request to "/" will therefore be handled by home().


# Gemini client.
# GEMINI_API_KEY is read from the environment.
client = genai.Client()


# Keep model configuration separate from application logic.
GEMINI_MODEL = "gemini-3.6-flash"


@app.route("/")
def home():

    # This returned string becomes the HTTP response content.
    return "PDF vocabulary Reader backend is running"


# Create an endpoint that will receive data for contextual explanation.
# Unlike the "/" route, this route accepts POST requests.
@app.route("/explain", methods=["POST"])
def explain():

    # Read the JSON body sent by script.js.
    # Flask converts the received JSON into a Python dictionary.
    data = request.get_json()


    # Earlier code******************************

    # For now, print the complete received data
    # so we can verify frontend → backend data transfer.
    # print("Received from frontend:")
    # print(data)

    # return "JSON received by Flask"

    # till here *****************************


    # Extract individual values using their JSON keys sent by script.js.
    clicked_word = data["clickedWord"]
    clicked_text_chunk = data["clickedTextChunk"]
    page_text = data["pageText"]

    print("Clicked word:", clicked_word)
    print("Clicked text chunk:", clicked_text_chunk)
    print("Page text:", page_text)


    # Build a prompt using the actual PDF context.
    # f"""...""" is a multiline f-string.
    # It inserts the actual values of clicked_word,
    # clicked_text_chunk and page_text into the prompt.
    prompt = f"""
You are helping a user understand vocabulary while reading a PDF.


Target word:
{clicked_word}

Clicked text fragment:
{clicked_text_chunk}

Page text:
{page_text}

The PDF text may contain broken spacing, headings, footnotes,
abbreviations, or other layout-related extraction problems.

Locate the clicked occurrence using the clicked text fragment.

Explain what the target word means specifically in this context In hinglish as well.

Give:
1. A simple meaning.
2. A short explanation of how the word is being used here.
3. antonym synonym and hindi meaning of the word

Keep the answer concise and easy to understand.
"""


    # NOTE:
    # Everything below is still part of explain(),
    # therefore it MUST remain indented.


    # Record the time immediately before calling Gemini.
    start_time = time.time()


    # This is the slow/external part of the request.
    # Flask sends our prompt over the network to Gemini
    # and waits here until Gemini returns a response.
    interaction = client.interactions.create(
        model=GEMINI_MODEL,
        input=prompt
    )


    # Gemini has now returned its response.
    # Record the current time again.
    end_time = time.time()


    # Difference tells us approximately how much time
    # was spent waiting for the Gemini API call.
    print(
        "Gemini response time:",
        end_time - start_time,
        "seconds"
    )


    # Extract generated text from Gemini's response object.
    explanation = interaction.output_text

    print("Gemini explanation:", explanation)


    # Send Gemini's answer back to script.js.
    # IMPORTANT: return must also remain inside explain().
    return explanation



# Temporary route only for testing Flask → Gemini communication.
# @app.route("/test-gemini")
# def test_gemini():

#     # Send a simple test request to Gemini.
#     interaction = client.interactions.create(
#         model="gemini-3.6-flash",
#         input="Explain the word 'divine' in one simple sentence."
#     )

#     # output_text contains Gemini's generated text.
#     return interaction.output_text