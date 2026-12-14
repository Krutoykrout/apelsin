import os
import sys
import glob

PROJECT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

sys.path.insert(0, PROJECT_DIR)

for site_packages in glob.glob(os.path.join(PROJECT_DIR, 'venv', 'lib*', 'python*', 'site-packages')):
    sys.path.insert(0, site_packages)

from dotenv import load_dotenv
load_dotenv(os.path.join(PROJECT_DIR, '.env'))

from app import app as application
